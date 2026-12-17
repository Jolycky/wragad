// Mengekspor email yang tersimpan menjadi data latih untuk notebook pengenal transaksi.
// Hasilnya berisi email bank yang asli, jadi selalu ditulis ke privat/, yang tidak masuk git.
//
//   npm run ekspor-latih
//
// Kolom `tebakan` diisi skrip ini dan dihitung ulang tiap ekspor. Kolom `label` hanya diisi tangan,
// dan isinya dari berkas lama tidak pernah ditimpa.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

export const COLUMNS = ['id', 'diterima', 'domain', 'subjek', 'teks', 'status', 'tebakan', 'label']
// Isi email dipotong. Kalimat yang membedakan kabar transaksi dari promo ada di bagian awal.
const MAX_TEXT_CHARS = 4000

// Membaca CSV dengan tanda kutip ganda, termasuk isi yang memuat koma dan baris baru.
export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
export const toCsv = (rows) => `${rows.map((r) => r.map(quote).join(',')).join('\n')}\n`

// Email yang hanya punya versi HTML: tag dibuang secukupnya untuk dibaca model, bukan untuk ditampilkan.
export function plainText(text, html) {
  // Teks yang kosong atau hanya spasi dianggap tidak ada, supaya versi HTML-nya yang dipakai.
  const source = text?.trim()
    ? text
    : (html ?? '')
        .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
  return source.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_CHARS)
}

const domainOf = (sender) => (sender.match(/@([^>\s]+)/)?.[1] ?? '').toLowerCase()

// Dugaan dari apa yang sudah diketahui aplikasi saat ini. Hanya petunjuk untuk yang mengisi label:
// notebook tidak memakainya sebagai jawaban benar.
function guess(row) {
  if (row.punya_transaksi || row.status === 'terparse') return 'transaksi'
  if (row.status === 'diabaikan') return 'bukan'
  return ''
}

export function exportTraining(dbPath, outPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  const emails = db
    .prepare(
      `SELECT e.id, e.diterima_pada, e.pengirim, e.subjek, e.isi_teks, e.isi_html, e.status,
              EXISTS (SELECT 1 FROM transaksi t WHERE t.email_mentah_id = e.id AND t.dihapus_pada IS NULL) AS punya_transaksi
       FROM email_mentah e ORDER BY e.diterima_pada, e.id`,
    )
    .all()
  db.close()

  // Label dari berkas lama dipertahankan, karena itu hasil kerja tangan.
  const kept = new Map()
  if (existsSync(outPath)) {
    const [header, ...rows] = parseCsv(readFileSync(outPath, 'utf8'))
    const idAt = header.indexOf('id')
    const labelAt = header.indexOf('label')
    for (const r of rows) if (r[labelAt]?.trim()) kept.set(r[idAt], r[labelAt].trim())
  }

  const rows = emails.map((e) => [
    e.id,
    e.diterima_pada,
    domainOf(e.pengirim),
    e.subjek ?? '',
    plainText(e.isi_teks, e.isi_html),
    e.status,
    guess(e),
    kept.get(String(e.id)) ?? '',
  ])
  // Isinya email bank, jadi hanya pemilik berkas yang boleh membacanya.
  mkdirSync(dirname(outPath), { recursive: true, mode: 0o700 })
  // Ditulis ke berkas sementara lalu ditukar. Kalau penulisan terputus, berkas lama dan label tangannya utuh.
  // Berkas sementara selalu baru, jadi izinnya pasti 0600 walau berkas lama lebih longgar.
  // Namanya memuat nomor proses dan dibuat dengan 'wx' (gagal kalau sudah ada), jadi dua ekspor
  // yang jalan bersamaan tidak saling menimpa berkas sementaranya.
  const tempPath = `${outPath}.${process.pid}.baru`
  try {
    writeFileSync(tempPath, toCsv([COLUMNS, ...rows]), { mode: 0o600, flag: 'wx' })
    renameSync(tempPath, outPath)
  } catch (err) {
    rmSync(tempPath, { force: true })
    throw err
  }
  return { total: rows.length, labeled: rows.filter((r) => r[7] !== '').length, guessed: rows.filter((r) => r[6] !== '').length }
}

// Dijalankan langsung, bukan diimpor oleh uji.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dbPath = process.env.DB_PATH ?? './data/wragad.db'
  const outPath = 'privat/latih/email.csv'
  if (!existsSync(dbPath)) {
    console.error(`Database tidak ditemukan di ${dbPath}. Jalankan aplikasinya dulu, atau isi DB_PATH.`)
    process.exit(1)
  }
  const result = exportTraining(dbPath, outPath)
  console.log(`${result.total} email ditulis ke ${outPath}. ${result.labeled} sudah kamu beri label, ${result.total - result.labeled} belum.`)
  console.log(`Kolom tebakan terisi untuk ${result.guessed} email. Itu dugaan aplikasi, bukan jawaban: periksa, lalu tulis "transaksi" atau "bukan" di kolom label.`)
  console.log('Setelah itu buka notebooks/pengenal-transaksi.ipynb.')
}
