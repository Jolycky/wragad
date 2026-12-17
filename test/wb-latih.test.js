// White box: ekspor data latih (scripts/ekspor-latih.mjs) dan penjaga notebook.
import assert from 'node:assert/strict'
import { chmodSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { sqliteStore } from '../dist/store-sqlite.js'
import { COLUMNS, exportTraining, parseCsv, plainText, toCsv } from '../scripts/ekspor-latih.mjs'
import { tempDir } from './bantuan.js'

const email = (over = {}) => ({
  messageId: 'm1', receivedAt: '2026-01-02T01:00:00.000Z', sender: '[UJI] Bank <Info@Bank.TEST>', envelopeSender: null,
  subject: '[UJI] Transfer berhasil', text: '[UJI] isi', html: null, headersJson: null, size: 9, status: 'baru', ...over,
})

async function setup() {
  const dir = tempDir()
  const dbPath = join(dir, 'uji.db')
  const store = sqliteStore(dbPath, './migrations')
  return { store, dbPath, out: join(dir, 'privat', 'latih', 'email.csv') }
}
const readRows = (out) => {
  const [header, ...rows] = parseCsv(readFileSync(out, 'utf8'))
  return rows.map((r) => Object.fromEntries(header.map((name, i) => [name, r[i]])))
}

test('WB-190 notebook di repo tidak menyimpan keluaran, karena keluarannya bisa memuat email asli', () => {
  const notebook = JSON.parse(readFileSync('notebooks/pengenal-transaksi.ipynb', 'utf8'))
  const cells = notebook.cells.filter((c) => c.cell_type === 'code')
  assert.ok(cells.length > 5, 'notebooknya berisi sel kode')
  for (const cell of cells) {
    assert.deepEqual(cell.outputs, [], 'jalankan: jupyter nbconvert --clear-output --inplace notebooks/pengenal-transaksi.ipynb')
    assert.equal(cell.execution_count, null)
  }
})

test('WB-191 CSV bolak-balik utuh walau isinya memuat koma, tanda kutip, dan baris baru', () => {
  const rows = [COLUMNS, ['1', 'a,b', 'kata "dikutip"', 'baris satu\nbaris dua', '', 'baru', '', '']]
  assert.deepEqual(parseCsv(toCsv(rows)), rows)
  // Berkas yang disimpan ulang oleh aplikasi lembar kerja: tanpa kutip dan dengan akhir baris Windows.
  assert.deepEqual(parseCsv('id,label\r\n7,transaksi\r\n8,\r\n'), [['id', 'label'], ['7', 'transaksi'], ['8', '']])
})

test('WB-192 teks untuk model: HTML dibuang tagnya, spasi dirapikan, dan dipotong', () => {
  assert.equal(plainText('  dua   kata \n', null), 'dua kata')
  assert.equal(
    plainText(null, '<style>p{color:red}</style><p>Transfer&nbsp;berhasil</p><script>x()</script><b>Rp1</b>'),
    'Transfer berhasil Rp1',
  )
  assert.equal(plainText(null, null), '')
  assert.equal(plainText('  \n', '<p>[UJI] teks kosong, HTML dipakai</p>'), '[UJI] teks kosong, HTML dipakai')
  assert.equal(plainText('x'.repeat(5000), null).length, 4000)
})

test('WB-193 ekspor menulis satu baris per email, dengan tebakan aplikasi terpisah dari label yang masih kosong', async () => {
  const { store, dbPath, out } = await setup()
  await store.saveEmail(email())
  await store.saveEmail(email({ messageId: 'm2', receivedAt: '2026-01-03T01:00:00.000Z', subject: '[UJI] Promo', status: 'diabaikan' }))
  await store.saveEmail(email({ messageId: 'm3', receivedAt: '2026-01-04T01:00:00.000Z', text: null, html: '<p>[UJI] hanya html</p>' }))
  await store.addTransaction(
    { occurredAt: '2026-01-04T01:00:00.000Z', amount: 1000, direction: 'keluar', merchant: '[UJI] Toko', account: null, categoryId: null, note: null, source: 'mcp', emailId: 3 },
    '2026-01-05T00:00:00.000Z',
  )

  assert.deepEqual(exportTraining(dbPath, out), { total: 3, labeled: 0, guessed: 2 })
  assert.equal(statSync(out).mode & 0o777, 0o600, 'hanya pemilik berkas yang bisa membaca')
  assert.deepEqual(readRows(out), [
    { id: '1', diterima: '2026-01-02T01:00:00.000Z', domain: 'bank.test', subjek: '[UJI] Transfer berhasil', teks: '[UJI] isi', status: 'baru', tebakan: '', label: '' },
    { id: '2', diterima: '2026-01-03T01:00:00.000Z', domain: 'bank.test', subjek: '[UJI] Promo', teks: '[UJI] isi', status: 'diabaikan', tebakan: 'bukan', label: '' },
    { id: '3', diterima: '2026-01-04T01:00:00.000Z', domain: 'bank.test', subjek: '[UJI] Transfer berhasil', teks: '[UJI] hanya html', status: 'baru', tebakan: 'transaksi', label: '' },
  ])
})

test('WB-194 ekspor ulang menjaga label tangan dan menghitung ulang tebakan', async () => {
  const { store, dbPath, out } = await setup()
  await store.saveEmail(email())
  await store.saveEmail(email({ messageId: 'm2', status: 'diabaikan' }))
  exportTraining(dbPath, out)

  // Pemilik memberi label dua email. Yang kedua berlawanan dengan tebakan aplikasi.
  const rows = parseCsv(readFileSync(out, 'utf8'))
  rows[1][7] = 'bukan'
  rows[2][7] = ' transaksi '
  writeFileSync(out, toCsv(rows))
  // Berkas lama dengan izin longgar dirapatkan lagi saat ekspor berikutnya.
  chmodSync(out, 0o644)
  assert.equal(statSync(out).mode & 0o777, 0o644)

  // Keadaan di aplikasi berubah: email pertama sekarang sudah dicatat.
  await store.setEmailStatus(1, 'terparse')
  await store.saveEmail(email({ messageId: 'm3' }))
  assert.deepEqual(exportTraining(dbPath, out), { total: 3, labeled: 2, guessed: 2 })
  assert.deepEqual(readRows(out).map((r) => [r.tebakan, r.label]), [['transaksi', 'bukan'], ['bukan', 'transaksi'], ['', '']])
  assert.equal(statSync(out).mode & 0o777, 0o600)
  assert.deepEqual(readdirSync(dirname(out)), ['email.csv'], 'berkas sementara tidak tertinggal')
})
