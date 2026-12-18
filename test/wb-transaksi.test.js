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

test('WB-90 parseRupiah accepts plain numbers, thousands dots, and an Rp prefix', () => {
  for (const [input, expected] of [
    ['25000', 25000], ['25.000', 25000], ['1.250.000', 1250000], ['Rp 25.000', 25000],
    ['rp25000', 25000], ['Rp. 7.500', 7500], [' 500 ', 500], ['999999999999', 999999999999],
  ]) assert.equal(parseRupiah(input), expected, input)
})

test('WB-91 parseRupiah rejects commas, fractions, zero, negatives, misplaced dots, and numbers that are too large', () => {
  for (const input of ['', 'abc', '25,5', '25,000', '25.5', '2.50', '0', '-500', '1.000.00', '1e5', '1000000000000', '25 000']) {
    assert.equal(parseRupiah(input), null, input)
  }
})

test('WB-92 formatRupiah uses thousands dots without spaces', () => {
  assert.equal(formatRupiah(25000), 'Rp25.000')
  assert.equal(formatRupiah(1250000), 'Rp1.250.000')
  assert.equal(formatRupiah(500), 'Rp500')
})

test('WB-93 wibToUtc shifts seven hours and rejects dates that do not exist', () => {
  assert.equal(wibToUtc('2026-01-02', '00:30'), '2026-01-01T17:30:00.000Z')
  assert.equal(wibToUtc('2026-01-02', '00.30'), '2026-01-01T17:30:00.000Z')
  for (const [d, t] of [['2026-02-31', '10:00'], ['2026-13-01', '10:00'], ['2026-01-02', '25:00'], ['', '10:00'], ['2026-01-02', '']]) {
    assert.equal(wibToUtc(d, t), null, `${d} ${t}`)
  }
  assert.deepEqual(wibParts('2026-01-01T17:30:00.000Z'), { date: '2026-01-02', time: '00:30', month: '2026-01' })
})

test('WB-94 months: the range follows WIB, shifting crosses the year boundary, names are in English', () => {
  assert.deepEqual(monthRange('2026-01'), { from: '2025-12-31T17:00:00.000Z', to: '2026-01-31T17:00:00.000Z' })
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(formatMonth('2026-12'), 'December 2026')
  assert.equal(isMonth('2026-12'), true)
  for (const bad of ['2026-13', '2026-1', '26-01', 'abc', '', '1999-12', '3000-01', '9999-12']) assert.equal(isMonth(bad), false, bad)
  assert.equal(shiftMonth('2000-01', -1), '1999-12')
  assert.equal(shiftMonth('0001-01', -1), '0000-12')
})

test('WB-95 a valid form becomes transaction fields', () => {
  const { fields: f, errors } = readTransactionForm(form({ akun: ' Tunai ', catatan: 'catatan uji' }), [])
  assert.deepEqual(errors, {})
  assert.deepEqual(f, fields({ account: 'Tunai', note: 'catatan uji' }))
})

test('WB-96 form: each wrong field gets its own message, and the old input is returned', () => {
  const { fields: f, errors, values } = readTransactionForm(
    { tanggal: '2026-02-31', jam: '10:00', jumlah: '25,5', arah: 'lain', merchant: ' ', akun: 'a'.repeat(101), catatan: 'c'.repeat(501), kategori: '9' },
    [{ id: 1, name: 'Ada' }],
  )
  assert.equal(f, null)
  assert.deepEqual(Object.keys(errors).sort(), ['akun', 'arah', 'catatan', 'jumlah', 'kategori', 'merchant', 'tanggal'])
  assert.equal(values.jumlah, '25,5')
  assert.equal(readTransactionForm(form({ merchant: 'm'.repeat(201) }), []).errors.merchant, 'Use at most 200 characters.')
  assert.equal(readTransactionForm({}, []).fields, null)
  const badTime = readTransactionForm(form({ jam: '25:00' }), [])
  assert.deepEqual(Object.keys(badTime.errors), ['jam'])
  assert.deepEqual(Object.keys(readTransactionForm(form({ tanggal: '', jam: '' }), []).errors), ['tanggal'])
})

test('WB-97 the form accepts an existing category', () => {
  assert.equal(readTransactionForm(form({ kategori: '1' }), [{ id: 1, name: 'Ada' }]).fields.categoryId, 1)
})

test('WB-100 storage: add, read, and list within a range, newest first', async () => {
  const { store } = setup()
  const a = await store.addTransaction({ ...fields(), source: 'manual' }, NOW)
  const b = await store.addTransaction({ ...fields({ occurredAt: '2026-01-03T05:00:00.000Z', merchant: '[UJI] Tempat B' }), source: 'mcp' }, NOW)
  await store.addTransaction({ ...fields({ occurredAt: '2026-02-01T00:00:00.000Z' }), source: 'manual' }, NOW)
  assert.equal((await store.getTransaction(a)).source, 'manual')
  assert.deepEqual({ ...(await store.getTransaction(a)) }, { id: a, ...fields(), category: null, categoryIcon: null, categoryColor: null, source: 'manual', status: 'dikonfirmasi', emailId: null })
  const { from, to } = monthRange('2026-01')
  assert.deepEqual((await store.listTransactions(from, to)).map((t) => t.id), [b, a])
  assert.equal(await store.getTransaction(999), null)
})

test('WB-101 storage: the same kunci_dedup is not recorded twice, transactions without a key may repeat', async () => {
  const { store } = setup()
  assert.ok(await store.addTransaction({ ...fields(), source: 'email', dedupKey: 'k1' }, NOW))
  assert.equal(await store.addTransaction({ ...fields(), source: 'email', dedupKey: 'k1' }, NOW), null)
  assert.ok(await store.addTransaction({ ...fields(), source: 'manual' }, NOW))
  assert.ok(await store.addTransaction({ ...fields(), source: 'manual' }, NOW))
})

test('WB-102 storage: edit, delete, restore', async () => {
  const { store } = setup()
  const id = await store.addTransaction({ ...fields(), source: 'manual' }, NOW)
  assert.equal(await store.updateTransaction(id, fields({ amount: 30000, merchant: '[UJI] Diubah' })), true)
  assert.equal((await store.getTransaction(id)).amount, 30000)
  assert.equal(await store.setTransactionDeleted(id, NOW), true)
  assert.equal(await store.getTransaction(id), null)
  assert.equal(await store.updateTransaction(id, fields()), false, 'a deleted transaction cannot be edited')
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 0)
  assert.equal(await store.setTransactionDeleted(id, null), true)
  assert.equal((await store.getTransaction(id)).merchant, '[UJI] Diubah')
  assert.equal(await store.setTransactionDeleted(999, NOW), false)
  assert.equal(await store.setTransactionDeleted(id, null), false, 'restoring one that is not deleted is not a change')
  await store.setTransactionDeleted(id, '2026-01-06T00:00:00.000Z')
  assert.equal(await store.setTransactionDeleted(id, NOW), false, 'deleting twice does not change the deletion time')
})

test('WB-103 storage: the database rejects a zero amount, an unknown direction, and a missing category', async () => {
  const { store } = setup()
  await assert.rejects(store.addTransaction({ ...fields({ amount: 0 }), source: 'manual' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields({ direction: 'lain' }), source: 'manual' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields({ categoryId: 99 }), source: 'manual' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields(), source: 'lain' }, NOW))
  await assert.rejects(store.addTransaction({ ...fields({ amount: 1.5 }), source: 'manual' }, NOW), 'fractional rupiah')
  await assert.rejects(store.addTransaction({ ...fields(), source: 'email', emailId: 99 }, NOW), 'a source email that does not exist')
})

test('WB-104 storage: categories are unique and sorted, the summary totals by direction and category', async () => {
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
    { direction: 'masuk', categoryId: null, category: null, categoryIcon: null, categoryColor: null, total: 90000, count: 1 },
    { direction: 'keluar', categoryId: catA.id, category: '[UJI] Kategori A', categoryIcon: null, categoryColor: null, total: 15000, count: 2 },
    { direction: 'keluar', categoryId: null, category: null, categoryIcon: null, categoryColor: null, total: 7000, count: 1 },
  ])
})

test('WB-110 an empty Transactions screen names its month and the next step', async () => {
  const html = await (await setup().get('/transactions?month=2026-01')).text()
  assert.match(html, /<h1>Transactions<\/h1>\s*<nav class="periode" aria-label="Month">.*?<strong aria-current="page">January 2026<\/strong>/s)
  assert.match(html, /<div class="kosong"><h2>No transactions in January 2026 yet<\/h2><p>What you record will line up here by day/)
  assert.equal((html.match(/<a class="tombol" href="\/transactions\/new">/g) ?? []).length, 1, 'one Add transaction button')
  assert.match(html, /<div class="kosong">(?:(?!<\/div>).)*<a class="tombol" href="\/transactions\/new">/s, 'the button sits inside the empty block')
  assert.doesNotMatch(html, /transactions? recorded\./)
  // Bulan sebelum dan sesudahnya. Bulan yang belum datang tidak ditawarkan (LN-30).
  assert.match(html, /href="\/transactions\?month=2025-12"><span aria-hidden="true">‹(?:&nbsp;|\u00a0)<\/span>December 2025<\/a>/)
  assert.match(html, /href="\/transactions\?month=2026-02">February 2026<span aria-hidden="true">(?:&nbsp;|\u00a0)›<\/span><\/a>/)
  const now = await (await setup().get(`/transactions?month=${wibParts(new Date().toISOString()).month}`)).text()
  // Bulan dibaca sesudah jawaban datang, supaya uji tidak gagal kalau pergantian bulan jatuh di tengahnya.
  const thisMonth = wibParts(new Date().toISOString()).month
  assert.doesNotMatch(now, new RegExp(`month=${shiftMonth(thisMonth, 1)}`), 'no link to a month that has not come yet')
  const first = await (await setup().get('/transactions?month=2000-01')).text()
  assert.doesNotMatch(first, /month=1999-12/, 'no link before the earliest valid month')
})

test('WB-111 an invalid month is replaced by the current month, not an error', async () => {
  const before = formatMonth(wibParts(new Date().toISOString()).month)
  const res = await setup().get('/transactions?month=2026-99')
  const after = formatMonth(wibParts(new Date().toISOString()).month)
  assert.equal(res.status, 200)
  assert.match(await res.text(), new RegExp(`<strong aria-current="page">(${before}|${after})</strong>`))
})

test('WB-112 an empty form holds today, direction out, and no category choice if there are no categories', async () => {
  const before = wibParts(new Date().toISOString()).date
  const html = await (await setup().get('/transactions/new')).text()
  const after = wibParts(new Date().toISOString()).date
  assert.match(html, new RegExp(`type="date"[^>]*value="(${before}|${after})"`))
  assert.match(html, /name="arah" value="keluar" checked/)
  assert.doesNotMatch(html, /name="kategori"/)
  for (const name of ['jumlah', 'merchant', 'tanggal', 'jam', 'akun', 'catatan']) {
    assert.match(html, new RegExp(`<label for="f-${name}">`), name)
  }
})

test('WB-113 saving a transaction: redirected to its month, then shown with sign, amount, day, and WIB time', async () => {
  const { post, get, store } = setup()
  await store.addCategory('[UJI] Kategori A')
  const res = await post('/transactions', form({ kategori: '1', akun: 'Tunai' }))
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/transactions?month=2026-01&saved')
  const html = await (await get(res.headers.get('location'))).text()
  assert.match(html, /role="status"><p>Transaction saved\.<\/p>/)
  assert.match(html, /<section class="kartu"><header class="kartu-kepala"><h2 class="hari">Friday, 2 Jan 2026<\/h2><span class="jam">Spent Rp25\.000<\/span><\/header>/, 'one card per day with its spending')
  assert.match(html, /<span class="subjek">\[UJI\] Tempat A<\/span>/)
  assert.match(html, /<span class="pengirim">\[UJI\] Kategori A, Tunai<\/span>/)
  assert.match(html, /<span class="sr">Expense <\/span>−Rp25\.000/)
  assert.match(html, /<span class="jam">00:30 WIB<\/span>/)
  assert.match(html, /1 transaction recorded\./)
})

test('WB-114 income gets a plus sign and text, no category is written as it is', async () => {
  const { post, get } = setup()
  await post('/transactions', form({ arah: 'masuk' }))
  const html = await (await get('/transactions?month=2026-01')).text()
  assert.match(html, /<span class="sr">Income <\/span>\+Rp25\.000/)
  assert.match(html, /<span class="pengirim">No category<\/span>/)
})

test('WB-115 wrong input: 400, not saved, messages linked to their fields, old input kept', async () => {
  const { post, store } = setup()
  const res = await post('/transactions', form({ jumlah: '25,5', merchant: '' }))
  assert.equal(res.status, 400)
  const html = await res.text()
  assert.match(html, /role="alert">Not saved\. 2 fields need fixing\./)
  assert.match(html, /id="f-jumlah-salah">Fix this: The amount must be a whole number above zero/)
  assert.match(html, /value="25,5"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*value="25,5"/)
  assert.match(html, /aria-describedby="f-jumlah-petunjuk f-jumlah-salah"/)
  assert.match(html, /id="f-merchant"[^>]*aria-invalid="true"[^>]*aria-describedby="f-merchant-petunjuk f-merchant-salah"|aria-invalid="true"[^>]*aria-describedby="f-merchant-petunjuk f-merchant-salah"[^>]*id="f-merchant"/)
  const wrong = await (await post('/transactions', form({ arah: 'lain', jam: '99:99' }))).text()
  assert.match(wrong, /<fieldset aria-describedby="f-arah-salah">/)
  assert.equal(wrong.match(/name="arah"[^>]*aria-invalid="true"/g).length, 2)
  assert.match(wrong, /id="f-jam-salah">Fix this: The time is not valid/)
  assert.match(wrong, /type="time"[^>]*aria-describedby="f-jam-salah"/)
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 0)
})

test('WB-116 editing a transaction: the form holds old values, then new values are saved', async () => {
  const { post, get, store } = setup()
  await post('/transactions', form())
  const html = await (await get('/transactions/1')).text()
  assert.match(html, /<h1>Edit transaction<\/h1>/)
  assert.match(html, /value="25000"/)
  assert.match(html, /value="\[UJI\] Tempat A"/)
  assert.match(html, /type="time"[^>]*value="00:30"/)
  const res = await post('/transactions/1', form({ jumlah: '30000', tanggal: '2026-02-10' }))
  assert.equal(res.headers.get('location'), '/transactions?month=2026-02&saved')
  assert.equal((await store.getTransaction(1)).amount, 30000)
  assert.equal((await post('/transactions/1', form({ jumlah: 'x' }))).status, 400)
})

test('WB-117 delete then undo: gone from the list, the Undo button appears, then it comes back', async () => {
  const { post, get } = setup()
  await post('/transactions', form())
  const gone = await post('/transactions/1/delete')
  assert.equal(gone.headers.get('location'), '/transactions?month=2026-01&deleted=1')
  const html = await (await get(gone.headers.get('location'))).text()
  assert.match(html, /Transaction deleted\./)
  assert.match(html, /<form method="post" action="\/transactions\/1\/restore">/)
  assert.doesNotMatch(html, /\[UJI\] Tempat A/)
  assert.equal((await get('/transactions/1')).status, 404)
  const back = await post('/transactions/1/restore')
  assert.equal((await post('/transactions/1/restore')).status, 303, 'Undo pressed twice')
  assert.equal(back.headers.get('location'), '/transactions?month=2026-01&restored')
  assert.match(await (await get(back.headers.get('location'))).text(), /Transaction restored\..*\[UJI\] Tempat A/s)
})

test('WB-118 missing or invalid transaction IDs get a 404 on every route', async () => {
  const { post, get } = setup()
  for (const id of ['999', 'abc', '0', '-1', '1.5']) {
    assert.equal((await get(`/transactions/${id}`)).status, 404, id)
    assert.equal((await post(`/transactions/${id}`, form())).status, 404, id)
    assert.equal((await post(`/transactions/${id}/delete`)).status, 404, id)
    assert.equal((await post(`/transactions/${id}/restore`)).status, 404, id)
  }
  assert.match(await (await get('/transactions/999')).text(), /Transaction not found/)
})

test('WB-119 forms from other sites or without Origin get a 403 and are not saved', async () => {
  const { post, store } = setup()
  for (const headers of [{ Origin: 'http://jahat.example' }, {}, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const res = await post('/transactions', form(), headers)
    assert.equal(res.status, 403, JSON.stringify(headers))
    assert.match(await res.text(), /Request rejected/)
  }
  assert.equal((await post('/transactions', form(), { 'Sec-Fetch-Site': 'same-origin' })).status, 303)
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 1)
})

test('WB-120 form input is shown as text, not tags', async () => {
  const { post, get } = setup()
  await post('/transactions', form({ merchant: '<script>alert(1)</script>', catatan: '<img src=x onerror=alert(1)>' }))
  for (const path of ['/transactions?month=2026-01', '/transactions/1']) {
    const html = await (await get(path)).text()
    assert.doesNotMatch(html, /<script>alert|<img src=x/, path)
    assert.match(html, /&lt;script&gt;alert\(1\)/, path)
  }
})

test('WB-121 a form body over the limit gets a 413', async () => {
  const { post } = setup()
  assert.equal((await post('/transactions', form({ catatan: 'x'.repeat(30_000) }))).status, 413)
})

test('WB-122 empty Overview screen: zero totals, then a block that says why and the next step', async () => {
  const html = await (await setup().get('/?month=2026-01')).text()
  assert.match(html, /<title>Overview for January 2026 · Wragad<\/title>.*<h1>Overview<\/h1>/s)
  assert.deepEqual(numbers(html), [['Expenses', 'Rp0'], ['Income', 'Rp0'], ['Cash flow', 'Rp0']])
  assert.match(html, /<div class="kosong"><h2>No transactions in January 2026 yet<\/h2><p>The three numbers above are still zero\./)
  assert.match(html, /<a class="tombol" href="\/transactions\/new">/)
  assert.doesNotMatch(html, /<table/)
})

test('WB-126 the Overview is the home page: the old address redirects with its month, and the page steps by month (LN-01, LN-30)', async () => {
  const { get } = setup()
  for (const [from, to] of [['/overview?month=2026-01', '/?month=2026-01'], ['/overview', '/']]) {
    const res = await get(from)
    assert.deepEqual([res.status, res.headers.get('location')], [301, to])
  }
  const html = await (await get('/?month=2026-01')).text()
  assert.match(html, /<nav class="menu"[^>]*>.*?<a href="\/" aria-current="page">/s)
  assert.match(html, /<nav class="periode" aria-label="Month"><a href="\/\?month=2025-12">/)
  assert.match(html, /<strong aria-current="page">January 2026<\/strong><a href="\/\?month=2026-02">/)
  assert.match(html, /<h2>Spending by category<\/h2>|No transactions in January 2026 yet/)
  const now = await (await get('/')).text()
  const thisMonth = wibParts(new Date().toISOString()).month
  assert.doesNotMatch(now, new RegExp(`/\\?month=${shiftMonth(thisMonth, 1)}`), 'no next-month link on the current month')
  // Di tab bawah, halaman utama ditandai sedang dibuka.
  for (const [path, tab] of [['/', '/'], ['/transactions', '/transactions'], ['/review', '/review']]) {
    const bar = (await (await get(path)).text()).match(/<nav class="tab"[^>]*>.*?<\/nav>/s)[0]
    assert.deepEqual([...bar.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map((m) => m[1]), [tab], path)
  }
})

test('WB-123 the Overview screen totals expenses and income, then breaks expenses down by category', async () => {
  const { post, get, store } = setup()
  await store.addCategory('[UJI] Kategori A')
  await post('/transactions', form({ jumlah: '10.000', kategori: '1' }))
  await post('/transactions', form({ jumlah: '5000', kategori: '1' }))
  await post('/transactions', form({ jumlah: '7000' }))
  await post('/transactions', form({ jumlah: '90000', arah: 'masuk' }))
  await post('/transactions', form({ jumlah: '1', tanggal: '2026-02-01' }))
  const html = await (await get('/?month=2026-01')).text()
  assert.deepEqual(numbers(html), [['Expenses', 'Rp22.000'], ['Income', 'Rp90.000'], ['Cash flow', 'Plus +Rp68.000']])
  assert.match(html, /<div class="angka utama"><dt>Expenses<\/dt>/, 'expenses are the main number')
  // Legenda donat: chip, nama, jumlah, banyak transaksi, dan bagiannya (KT-31).
  const rows = [...html.matchAll(/<li><span class="(chip[^"]*)" aria-hidden="true">.*?<\/span><span class="rinci-atas"><span class="subjek">([^<]+)<\/span><span class="jumlah">([^<]+)<\/span><\/span><span class="pengirim">(\d+) transactions?, (\d+)% of expenses<\/span><\/li>/gs)].map((m) => m.slice(1))
  assert.deepEqual(rows, [['chip k1', '[UJI] Kategori A', 'Rp15.000', '2', '68'], ['chip', 'No category', 'Rp7.000', '1', '32']])
  // Dua potongan: kategori pertama dengan warna 1, tanpa kategori abu-abu, dipisah celah sewarna kartu (KT-30).
  const donut = html.match(/<div class="donat" style="background: conic-gradient\(([^"]+)\)" aria-hidden="true">/)[1]
  assert.equal(donut, 'var(--k1) 0.00deg 243.95deg, var(--bg) 243.95deg 245.45deg, var(--batas) 245.45deg 358.50deg, var(--bg) 358.50deg 360.00deg')
  assert.equal((html.match(/<a (?:class="berchip" )?href="\/transactions\/\d+">/g) ?? []).length, 4, 'only that month\'s latest transactions')
  assert.match(html, /href="\/transactions\?month=2026-01">See all transactions in January 2026<\/a>/)
})

test('WB-125 the overview shows only the five latest transactions, and a day with no expenses still has a total', async () => {
  const { post, get } = setup()
  for (let day = 1; day <= 6; day++) await post('/transactions', form({ tanggal: `2026-01-0${day}`, merchant: `[UJI] Hari ${day}` }))
  const month = await (await get('/?month=2026-01')).text()
  const shown = [...month.matchAll(/<span class="subjek">\[UJI\] Hari (\d)<\/span>/g)].map((m) => m[1])
  assert.deepEqual(shown, ['6', '5', '4', '3', '2'], 'the five newest, the oldest is left out')

  await post('/transactions', form({ arah: 'masuk', tanggal: '2026-02-03' }))
  const list = await (await get('/transactions?month=2026-02')).text()
  assert.match(list, /<span class="jam">Spent Rp0<\/span>/, 'a day with only income')
})

test('WB-124 a month with only income shows no empty table', async () => {
  const { post, get } = setup()
  await post('/transactions', form({ arah: 'masuk' }))
  const html = await (await get('/?month=2026-01')).text()
  assert.match(html, /No expenses recorded this month\./)
  assert.doesNotMatch(html, /<table/)
})
