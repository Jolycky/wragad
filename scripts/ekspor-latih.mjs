// Mengekspor email yang tersimpan menjadi data latih untuk notebook pengenal transaksi.
// Hasilnya berisi email bank yang asli, jadi selalu ditulis ke privat/, yang tidak masuk git.
//
//   npm run ekspor-latih
//
// Label yang sudah diisi tangan di berkas lama tidak ditimpa saat ekspor diulang.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

export const COLUMNS = ['id', 'diterima', 'domain', 'subjek', 'teks', 'status', 'label']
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
  const source =
    text ??
    (html ?? '')
      .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
  return source.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_CHARS)
}

const domainOf = (sender) => (sender.match(/@([^>\s]+)/)?.[1] ?? '').toLowerCase()

// Tebakan awal dari apa yang sudah diketahui aplikasi. Kosong berarti harus diisi tangan.
function firstGuess(row) {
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
    for (const r of rows) if (r[labelAt]) kept.set(r[idAt], r[labelAt])
  }

  const rows = emails.map((e) => [
    e.id,
    e.diterima_pada,
    domainOf(e.pengirim),
    e.subjek ?? '',
    plainText(e.isi_teks, e.isi_html),
    e.status,
    kept.get(String(e.id)) ?? firstGuess(e),
  ])
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, toCsv([COLUMNS, ...rows]))
  return { total: rows.length, labeled: rows.filter((r) => r[6] !== '').length, keptByHand: kept.size }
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
  console.log(`${result.total} email ditulis ke ${outPath}. ${result.labeled} sudah berlabel, ${result.total - result.labeled} masih kosong.`)
  console.log('Isi kolom label yang kosong dengan "transaksi" atau "bukan", lalu buka notebooks/pengenal-transaksi.ipynb.')
}
