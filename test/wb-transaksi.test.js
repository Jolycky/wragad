// White box: uang, waktu, formulir, penyimpanan transaksi, dan rute layar Transaksi serta Bulan ini.
// Rute dipanggil lewat app.request dengan SQLite sungguhan di folder sementara.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { formatRupiah, parseRupiah } from '../dist/money.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { readTransactionForm } from '../dist/transaksi-form.js'
import { formatMonth, isMonth, monthRange, shiftMonth, wibParts, wibToUtc } from '../dist/waktu.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'

function setup() {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  const app = createApp(() => ({ store, webhookSecret: undefined, allowedHosts: ['localhost'] }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, fields = {}, headers = { Origin: ORIGIN }) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(fields).toString(),
    })
  return { store, get, post }
}

// Isian formulir yang sah. Nilainya berlabel uji, bukan transaksi sungguhan.
const form = (over = {}) => ({
  tanggal: '2026-01-02', jam: '00:30', jumlah: '25.000', arah: 'keluar',
  merchant: '[UJI] Tempat A', akun: '', kategori: '', catatan: '', ...over,
})
const fields = (over = {}) => ({
  occurredAt: '2026-01-01T17:30:00.000Z', amount: 25000, direction: 'keluar',
  merchant: '[UJI] Tempat A', account: null, categoryId: null, note: null, ...over,
})
const NOW = '2026-01-05T00:00:00.000Z'
// Tiga angka di kepala halaman Bulan ini, sebagai pasangan label dan isi tanpa tag.
const numbers = (html) =>
  [...html.matchAll(/<div class="angka[^"]*"><dt>([^<]+)<\/dt><dd>(.*?)<\/dd><\/div>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, '')])

test('WB-90 parseRupiah menerima angka polos, titik ribuan, dan awalan Rp', () => {
  for (const [input, expected] of [
    ['25000', 25000], ['25.000', 25000], ['1.250.000', 1250000], ['Rp 25.000', 25000],
    ['rp25000', 25000], ['Rp. 7.500', 7500], [' 500 ', 500], ['999999999999', 999999999999],
  ]) assert.equal(parseRupiah(input), expected, input)
})

test('WB-91 parseRupiah menolak koma, pecahan, nol, negatif, titik yang salah tempat, dan angka terlalu besar', () => {
  for (const input of ['', 'abc', '25,5', '25,000', '25.5', '2.50', '0', '-500', '1.000.00', '1e5', '1000000000000', '25 000']) {
    assert.equal(parseRupiah(input), null, input)
  }
})

test('WB-92 formatRupiah memakai titik ribuan tanpa spasi', () => {
  assert.equal(formatRupiah(25000), 'Rp25.000')
  assert.equal(formatRupiah(1250000), 'Rp1.250.000')
  assert.equal(formatRupiah(500), 'Rp500')
})

test('WB-93 wibToUtc menggeser tujuh jam dan menolak tanggal yang tidak ada', () => {
  assert.equal(wibToUtc('2026-01-02', '00:30'), '2026-01-01T17:30:00.000Z')
  assert.equal(wibToUtc('2026-01-02', '00.30'), '2026-01-01T17:30:00.000Z')
  for (const [d, t] of [['2026-02-31', '10:00'], ['2026-13-01', '10:00'], ['2026-01-02', '25:00'], ['', '10:00'], ['2026-01-02', '']]) {
    assert.equal(wibToUtc(d, t), null, `${d} ${t}`)
  }
  assert.deepEqual(wibParts('2026-01-01T17:30:00.000Z'), { date: '2026-01-02', time: '00:30', month: '2026-01' })
})

test('WB-94 bulan: rentang mengikuti WIB, geser melewati pergantian tahun, nama dalam bahasa Indonesia', () => {
  assert.deepEqual(monthRange('2026-01'), { from: '2025-12-31T17:00:00.000Z', to: '2026-01-31T17:00:00.000Z' })
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(formatMonth('2026-12'), 'Desember 2026')
  assert.equal(isMonth('2026-12'), true)
  for (const bad of ['2026-13', '2026-1', '26-01', 'abc', '', '1999-12', '3000-01', '9999-12']) assert.equal(isMonth(bad), false, bad)
  assert.equal(shiftMonth('2000-01', -1), '1999-12')
  assert.equal(shiftMonth('0001-01', -1), '0000-12')
})

test('WB-95 formulir yang sah menjadi kolom transaksi', () => {
  const { fields: f, errors } = readTransactionForm(form({ akun: ' Tunai ', catatan: 'catatan uji' }), [])
  assert.deepEqual(errors, {})
  assert.deepEqual(f, fields({ account: 'Tunai', note: 'catatan uji' }))
})

test('WB-96 formulir: tiap isian yang salah mendapat pesannya sendiri, dan isian lama dikembalikan', () => {
  const { fields: f, errors, values } = readTransactionForm(
    { tanggal: '2026-02-31', jam: '10:00', jumlah: '25,5', arah: 'lain', merchant: ' ', akun: 'a'.repeat(101), catatan: 'c'.repeat(501), kategori: '9' },
    [{ id: 1, name: 'Ada' }],
  )
  assert.equal(f, null)
  assert.deepEqual(Object.keys(errors).sort(), ['akun', 'arah', 'catatan', 'jumlah', 'kategori', 'merchant', 'tanggal'])
  assert.equal(values.jumlah, '25,5')
  assert.equal(readTransactionForm(form({ merchant: 'm'.repeat(201) }), []).errors.merchant, 'Paling banyak 200 huruf.')
  assert.equal(readTransactionForm({}, []).fields, null)
  const badTime = readTransactionForm(form({ jam: '25:00' }), [])
  assert.deepEqual(Object.keys(badTime.errors), ['jam'])
  assert.deepEqual(Object.keys(readTransactionForm(form({ tanggal: '', jam: '' }), []).errors), ['tanggal'])
})

test('WB-97 formulir menerima kategori yang ada', () => {
  assert.equal(readTransactionForm(form({ kategori: '1' }), [{ id: 1, name: 'Ada' }]).fields.categoryId, 1)
})

test('WB-100 penyimpanan: tambah, baca, dan daftar dalam rentang, terbaru dulu', async () => {
  const { store } = setup()
  const a = await store.addTransaction({ ...fields(), source: 'manual' }, NOW)
  const b = await store.addTransaction({ ...fields({ occurredAt: '2026-01-03T05:00:00.000Z', merchant: '[UJI] Tempat B' }), source: 'mcp' }, NOW)
  await store.addTransaction({ ...fields({ occurredAt: '2026-02-01T00:00:00.000Z' }), source: 'manual' }, NOW)
  assert.equal((await store.getTransaction(a)).source, 'manual')
  assert.deepEqual({ ...(await store.getTransaction(a)) }, { id: a, ...fields(), category: null, source: 'manual', status: 'dikonfirmasi', emailId: null })
  const { from, to } = monthRange('2026-01')
  assert.deepEqual((await store.listTransactions(from, to)).map((t) => t.id), [b, a])
  assert.equal(await store.getTransaction(999), null)
})

test('WB-101 penyimpanan: kunci_dedup yang sama tidak tercatat dua kali, tanpa kunci boleh berulang', async () => {
  const { store } = setup()
  assert.ok(await store.addTransaction({ ...fields(), source: 'email', dedupKey: 'k1' }, NOW))
  assert.equal(await store.addTransaction({ ...fields(), source: 'email', dedupKey: 'k1' }, NOW), null)
  assert.ok(await store.addTransaction({ ...fields(), source: 'manual' }, NOW))
  assert.ok(await store.addTransaction({ ...fields(), source: 'manual' }, NOW))
})

test('WB-102 penyimpanan: ubah, hapus, pulihkan', async () => {
  const { store } = setup()
  const id = await store.addTransaction({ ...fields(), source: 'manual' }, NOW)
  assert.equal(await store.updateTransaction(id, fields({ amount: 30000, merchant: '[UJI] Diubah' })), true)
  assert.equal((await store.getTransaction(id)).amount, 30000)
  assert.equal(await store.setTransactionDeleted(id, NOW), true)
  assert.equal(await store.getTransaction(id), null)
  assert.equal(await store.updateTransaction(id, fields()), false, 'yang dihapus tidak bisa diubah')
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 0)
  assert.equal(await store.setTransactionDeleted(id, null), true)
  assert.equal((await store.getTransaction(id)).merchant, '[UJI] Diubah')
  assert.equal(await store.setTransactionDeleted(999, NOW), false)
  assert.equal(await store.setTransactionDeleted(id, null), false, 'memulihkan yang tidak dihapus bukan perubahan')
  await store.setTransactionDeleted(id, '2026-01-06T00:00:00.000Z')
  assert.equal(await store.setTransactionDeleted(id, NOW), false, 'menghapus dua kali tidak mengganti waktu hapus')
})

test('WB-103 penyimpanan: database menolak jumlah nol, arah asing, dan kategori yang tidak ada', async () => {
  const { store } = setup()
  await assert.rejects(store.addTransaction({ ...fields({ amount: 0 }), source: 'manual' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields({ direction: 'lain' }), source: 'manual' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields({ categoryId: 99 }), source: 'manual' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields(), source: 'lain' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields({ amount: 1.5 }), source: 'manual' }, NOW), 'pecahan rupiah')
  await assert.rejects(store.addTransaction({ ...fields(), source: 'email', emailId: 99 }, NOW), 'email asal yang tidak ada')
})

test('WB-104 penyimpanan: kategori unik dan terurut, ringkasan menjumlah per arah dan kategori', async () => {
  const { store } = setup()
  assert.equal(await store.addCategory('[UJI] Kategori B'), true)
  assert.equal(await store.addCategory('[UJI] Kategori A'), true)
  assert.equal(await store.addCategory('[UJI] Kategori A'), false)
  const [catA] = await store.listCategories()
  assert.equal(catA.name, '[UJI] Kategori A')
  for (const over of [{ amount: 10000, categoryId: catA.id }, { amount: 5000, categoryId: catA.id }, { amount: 7000 }, { amount: 90000, direction: 'masuk' }]) {
    await store.addTransaction({ ...fields(over), source: 'manual' }, NOW)
  }
  const deleted = await store.addTransaction({ ...fields({ amount: 999 }), source: 'manual' }, NOW)
  await store.setTransactionDeleted(deleted, NOW)
  const { from, to } = monthRange('2026-01')
  assert.deepEqual((await store.summarize(from, to)).map((r) => ({ ...r })), [
    { direction: 'masuk', category: null, total: 90000, count: 1 },
    { direction: 'keluar', category: '[UJI] Kategori A', total: 15000, count: 2 },
    { direction: 'keluar', category: null, total: 7000, count: 1 },
  ])
})

test('WB-110 layar Transaksi kosong menyebut bulannya dan langkah berikutnya', async () => {
  const html = await (await setup().get('/transaksi?bulan=2026-01')).text()
  assert.match(html, /<h1>Transaksi Januari 2026<\/h1>/)
  assert.match(html, /<div class="kosong"><h2>Belum ada transaksi di Januari 2026<\/h2><p>Yang kamu catat akan berbaris di sini per hari/)
  assert.equal((html.match(/<a class="tombol" href="\/transaksi\/baru">/g) ?? []).length, 1, 'satu tombol Catat transaksi')
  assert.match(html, /<div class="kosong">(?:(?!<\/div>).)*<a class="tombol" href="\/transaksi\/baru">/s, 'tombolnya di dalam blok kosong')
  assert.doesNotMatch(html, /transaksi tercatat\./)
  assert.match(html, /href="\/transaksi\?bulan=2025-12">Desember 2025<\/a>/)
  assert.match(html, /href="\/transaksi\?bulan=2026-02">Februari 2026<\/a>/)
})

test('WB-111 bulan yang tidak sah diganti bulan sekarang, bukan error', async () => {
  const before = formatMonth(wibParts(new Date().toISOString()).month)
  const res = await setup().get('/transaksi?bulan=2026-99')
  const after = formatMonth(wibParts(new Date().toISOString()).month)
  assert.equal(res.status, 200)
  assert.match(await res.text(), new RegExp(`<h1>Transaksi (${before}|${after})</h1>`))
})

test('WB-112 formulir kosong berisi hari ini, arah keluar, dan tanpa pilihan kategori kalau belum ada kategori', async () => {
  const before = wibParts(new Date().toISOString()).date
  const html = await (await setup().get('/transaksi/baru')).text()
  const after = wibParts(new Date().toISOString()).date
  assert.match(html, new RegExp(`type="date"[^>]*value="(${before}|${after})"`))
  assert.match(html, /name="arah" value="keluar" checked/)
  assert.doesNotMatch(html, /name="kategori"/)
  for (const name of ['jumlah', 'merchant', 'tanggal', 'jam', 'akun', 'catatan']) {
    assert.match(html, new RegExp(`<label for="f-${name}">`), name)
  }
})

test('WB-113 menyimpan transaksi: dialihkan ke bulannya, lalu tampil dengan tanda, jumlah, hari, dan jam WIB', async () => {
  const { post, get, store } = setup()
  await store.addCategory('[UJI] Kategori A')
  const res = await post('/transaksi', form({ kategori: '1', akun: 'Tunai' }))
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/transaksi?bulan=2026-01&tersimpan')
  const html = await (await get(res.headers.get('location'))).text()
  assert.match(html, /role="status"><p>Transaksi tersimpan\.<\/p>/)
  assert.match(html, /<section class="kartu"><header class="kartu-kepala"><h2 class="hari">Jumat, 2 Jan 2026<\/h2><span class="jam">Keluar Rp25\.000<\/span><\/header>/, 'kartu per hari dengan jumlah keluarnya')
  assert.match(html, /<span class="subjek">\[UJI\] Tempat A<\/span>/)
  assert.match(html, /<span class="pengirim">\[UJI\] Kategori A, Tunai<\/span>/)
  assert.match(html, /<span class="sr">Keluar <\/span>−Rp25\.000/)
  assert.match(html, /<span class="jam">00\.30 WIB<\/span>/)
  assert.match(html, /1 transaksi tercatat\./)
})

test('WB-114 uang masuk diberi tanda tambah dan teks, tanpa kategori ditulis apa adanya', async () => {
  const { post, get } = setup()
  await post('/transaksi', form({ arah: 'masuk' }))
  const html = await (await get('/transaksi?bulan=2026-01')).text()
  assert.match(html, /<span class="sr">Masuk <\/span>\+Rp25\.000/)
  assert.match(html, /<span class="pengirim">Tanpa kategori<\/span>/)
})

test('WB-115 isian salah: dijawab 400, tidak tersimpan, pesan tersambung ke kolomnya, isian lama tetap ada', async () => {
  const { post, store } = setup()
  const res = await post('/transaksi', form({ jumlah: '25,5', merchant: '' }))
  assert.equal(res.status, 400)
  const html = await res.text()
  assert.match(html, /role="alert">Belum tersimpan\. Ada 2 isian yang perlu diperbaiki\./)
  assert.match(html, /id="f-jumlah-salah">Perlu diperbaiki: Jumlah harus rupiah bulat/)
  assert.match(html, /value="25,5"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*value="25,5"/)
  assert.match(html, /aria-describedby="f-jumlah-petunjuk f-jumlah-salah"/)
  assert.match(html, /id="f-merchant"[^>]*aria-invalid="true"[^>]*aria-describedby="f-merchant-petunjuk f-merchant-salah"|aria-invalid="true"[^>]*aria-describedby="f-merchant-petunjuk f-merchant-salah"[^>]*id="f-merchant"/)
  const wrong = await (await post('/transaksi', form({ arah: 'lain', jam: '99:99' }))).text()
  assert.match(wrong, /<fieldset aria-describedby="f-arah-salah">/)
  assert.equal(wrong.match(/name="arah"[^>]*aria-invalid="true"/g).length, 2)
  assert.match(wrong, /id="f-jam-salah">Perlu diperbaiki: Jam tidak terbaca/)
  assert.match(wrong, /type="time"[^>]*aria-describedby="f-jam-salah"/)
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 0)
})

test('WB-116 mengubah transaksi: formulir terisi nilai lama, lalu nilai baru tersimpan', async () => {
  const { post, get, store } = setup()
  await post('/transaksi', form())
  const html = await (await get('/transaksi/1')).text()
  assert.match(html, /<h1>Ubah transaksi<\/h1>/)
  assert.match(html, /value="25000"/)
  assert.match(html, /value="\[UJI\] Tempat A"/)
  assert.match(html, /type="time"[^>]*value="00:30"/)
  const res = await post('/transaksi/1', form({ jumlah: '30000', tanggal: '2026-02-10' }))
  assert.equal(res.headers.get('location'), '/transaksi?bulan=2026-02&tersimpan')
  assert.equal((await store.getTransaction(1)).amount, 30000)
  assert.equal((await post('/transaksi/1', form({ jumlah: 'x' }))).status, 400)
})

test('WB-117 hapus lalu urungkan: hilang dari daftar, tombol Urungkan muncul, lalu kembali', async () => {
  const { post, get } = setup()
  await post('/transaksi', form())
  const gone = await post('/transaksi/1/hapus')
  assert.equal(gone.headers.get('location'), '/transaksi?bulan=2026-01&dihapus=1')
  const html = await (await get(gone.headers.get('location'))).text()
  assert.match(html, /Transaksi dihapus\./)
  assert.match(html, /<form method="post" action="\/transaksi\/1\/pulihkan">/)
  assert.doesNotMatch(html, /\[UJI\] Tempat A/)
  assert.equal((await get('/transaksi/1')).status, 404)
  const back = await post('/transaksi/1/pulihkan')
  assert.equal((await post('/transaksi/1/pulihkan')).status, 303, 'Urungkan ditekan dua kali')
  assert.equal(back.headers.get('location'), '/transaksi?bulan=2026-01&dipulihkan')
  assert.match(await (await get(back.headers.get('location'))).text(), /Transaksi dikembalikan\..*\[UJI\] Tempat A/s)
})

test('WB-118 nomor transaksi yang tidak ada atau tidak sah dijawab 404 di semua rute', async () => {
  const { post, get } = setup()
  for (const id of ['999', 'abc', '0', '-1', '1.5']) {
    assert.equal((await get(`/transaksi/${id}`)).status, 404, id)
    assert.equal((await post(`/transaksi/${id}`, form())).status, 404, id)
    assert.equal((await post(`/transaksi/${id}/hapus`)).status, 404, id)
    assert.equal((await post(`/transaksi/${id}/pulihkan`)).status, 404, id)
  }
  assert.match(await (await get('/transaksi/999')).text(), /Transaksi tidak ditemukan/)
})

test('WB-119 formulir dari situs lain atau tanpa Origin ditolak 403 dan tidak tersimpan', async () => {
  const { post, store } = setup()
  for (const headers of [{ Origin: 'http://jahat.example' }, {}, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const res = await post('/transaksi', form(), headers)
    assert.equal(res.status, 403, JSON.stringify(headers))
    assert.match(await res.text(), /Permintaan ditolak/)
  }
  assert.equal((await post('/transaksi', form(), { 'Sec-Fetch-Site': 'same-origin' })).status, 303)
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 1)
})

test('WB-120 isi formulir ditampilkan sebagai huruf, bukan tag', async () => {
  const { post, get } = setup()
  await post('/transaksi', form({ merchant: '<script>alert(1)</script>', catatan: '<img src=x onerror=alert(1)>' }))
  for (const path of ['/transaksi?bulan=2026-01', '/transaksi/1']) {
    const html = await (await get(path)).text()
    assert.doesNotMatch(html, /<script>alert|<img src=x/, path)
    assert.match(html, /&lt;script&gt;alert\(1\)/, path)
  }
})

test('WB-121 badan formulir di atas batas ditolak 413', async () => {
  const { post } = setup()
  assert.equal((await post('/transaksi', form({ catatan: 'x'.repeat(30_000) }))).status, 413)
})

test('WB-122 layar Bulan ini kosong: dua jumlah nol, lalu blok yang menyebut kenapa dan langkah berikutnya', async () => {
  const html = await (await setup().get('/bulan?bulan=2026-01')).text()
  assert.match(html, /<h1>Ringkasan Januari 2026<\/h1>/)
  assert.deepEqual(numbers(html), [['Uang keluar', 'Rp0'], ['Uang masuk', 'Rp0'], ['Selisih', 'Rp0']])
  assert.match(html, /<div class="kosong"><h2>Belum ada transaksi di Januari 2026<\/h2><p>Tiga angka di atas masih nol\./)
  assert.match(html, /<a class="tombol" href="\/transaksi\/baru">/)
  assert.doesNotMatch(html, /<table/)
})

test('WB-123 layar Bulan ini menjumlah keluar dan masuk, lalu merinci uang keluar per kategori', async () => {
  const { post, get, store } = setup()
  await store.addCategory('[UJI] Kategori A')
  await post('/transaksi', form({ jumlah: '10.000', kategori: '1' }))
  await post('/transaksi', form({ jumlah: '5000', kategori: '1' }))
  await post('/transaksi', form({ jumlah: '7000' }))
  await post('/transaksi', form({ jumlah: '90000', arah: 'masuk' }))
  await post('/transaksi', form({ jumlah: '1', tanggal: '2026-02-01' }))
  const html = await (await get('/bulan?bulan=2026-01')).text()
  assert.deepEqual(numbers(html), [['Uang keluar', 'Rp22.000'], ['Uang masuk', 'Rp90.000'], ['Selisih', 'Lebih +Rp68.000']])
  assert.match(html, /<div class="angka utama"><dt>Uang keluar<\/dt>/, 'uang keluar adalah angka utama')
  const rows = [...html.matchAll(/<li><span class="rinci-atas"><span class="subjek">([^<]+)<\/span><span class="jumlah">([^<]+)<\/span><\/span><span class="batang" aria-hidden="true"><span style="width: (\d+)%"><\/span><\/span><span class="pengirim">(\d+) transaksi, (\d+)% dari uang keluar<\/span><\/li>/g)].map((m) => m.slice(1))
  assert.deepEqual(rows, [['[UJI] Kategori A', 'Rp15.000', '68', '2', '68'], ['Tanpa kategori', 'Rp7.000', '32', '1', '32']])
  assert.equal((html.match(/<a href="\/transaksi\/\d+">/g) ?? []).length, 4, 'transaksi terakhir bulan itu saja')
  assert.match(html, /href="\/transaksi\?bulan=2026-01">Lihat semua transaksi Januari 2026<\/a>/)
})

test('WB-125 dasbor bulan menampilkan lima transaksi terakhir saja, dan hari tanpa uang keluar tetap punya jumlah', async () => {
  const { post, get } = setup()
  for (let day = 1; day <= 6; day++) await post('/transaksi', form({ tanggal: `2026-01-0${day}`, merchant: `[UJI] Hari ${day}` }))
  const month = await (await get('/bulan?bulan=2026-01')).text()
  const shown = [...month.matchAll(/<span class="subjek">\[UJI\] Hari (\d)<\/span>/g)].map((m) => m[1])
  assert.deepEqual(shown, ['6', '5', '4', '3', '2'], 'lima terbaru, yang paling lama tidak ikut')

  await post('/transaksi', form({ arah: 'masuk', tanggal: '2026-02-03' }))
  const list = await (await get('/transaksi?bulan=2026-02')).text()
  assert.match(list, /<span class="jam">Keluar Rp0<\/span>/, 'hari yang hanya berisi uang masuk')
})

test('WB-124 bulan yang hanya berisi uang masuk tidak menampilkan tabel kosong', async () => {
  const { post, get } = setup()
  await post('/transaksi', form({ arah: 'masuk' }))
  const html = await (await get('/bulan?bulan=2026-01')).text()
  assert.match(html, /Tidak ada uang keluar yang tercatat di bulan ini\./)
  assert.doesNotMatch(html, /<table/)
})
