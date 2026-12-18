// Black box: kasus diturunkan dari spesifikasi (docs/12 sampai docs/19), bukan dari kode. Aplikasi dijalankan
// seperti oleh pemakai (node dist/node.js) di port acak dengan database sementara, dan hanya dijangkau lewat
// HTTP. Model AI adalah server tiruan di mesin ini. Tidak ada impor dari src/ dan dist/.
// Tekniknya: partisi ekuivalen dan nilai batas, tabel keputusan, dan transisi status (docs/20-spesifikasi-pengujian.md).
// Semua nama, jumlah, dan email adalah data uji berlabel [UJI].
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import http from 'node:http'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { tempDir } from './bantuan.js'

const SECRET = 'rahasia-uji-bukan-rahasia-sungguhan'
const AI_KEY = 'kunci-ai-uji-bukan-kunci-sungguhan'
const MCP_TOKEN = 'token-mcp-uji-bukan-token-sungguhan'.padEnd(40, 'x')
const GMAIL_PASSWORD = 'sandi-aplikasi-uji-bukan-sungguhan'
const GOOGLE_CLIENT = 'uji-klien.apps.googleusercontent.com'
const GOOGLE_SECRET = 'rahasia-klien-uji-bukan-sungguhan'
const GOOGLE_REFRESH = 'token-segar-uji-bukan-sungguhan'
const GOOGLE_CODE = 'kode-uji-bukan-sungguhan'

async function freePort() {
  const srv = createServer().listen(0, '127.0.0.1')
  await once(srv, 'listening')
  const { port } = srv.address()
  srv.close()
  return port
}

// Server tiruan untuk model AI. Mencatat permintaan yang diterima dan menjawab sesuai pengaturan terakhir.
async function fakeModel(t) {
  const model = { requests: [], status: 200, content: '' }
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      model.requests.push({ headers: req.headers, body })
      res.statusCode = model.status
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ choices: [{ message: { content: model.content } }] }))
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  model.baseUrl = `http://127.0.0.1:${server.address().port}/v1`
  t.after(() => server.close())
  return model
}

// Satu aplikasi yang berjalan. env menambah atau menimpa pengaturan bawaan.
async function boot(t, env = {}) {
  const app = { port: await freePort(), log: '', dbPath: join(tempDir(), 'uji.db'), child: null }
  app.origin = `http://127.0.0.1:${app.port}`
  // Port dipilih dengan membuka lalu menutup soket, jadi ada celah sebelum server memakainya. Kalau ada yang
  // merebutnya, server mati dengan EADDRINUSE dan kita coba lagi dengan port baru. Itu hanya aman sebelum
  // data ditulis, jadi dipakai pada start pertama saja.
  app.start = async (retries = 0) => {
    app.log = ''
    app.child = spawn('node', ['dist/node.js'], {
      env: { PATH: process.env.PATH, PORT: String(app.port), HOST: '127.0.0.1', DB_PATH: app.dbPath, WEBHOOK_SECRET: SECRET, ...env },
    })
    app.child.stdout.on('data', (d) => (app.log += d))
    app.child.stderr.on('data', (d) => (app.log += d))
    for (let i = 0; i < 50 && !app.log.includes('running at') && app.child.exitCode === null; i++) await new Promise((r) => setTimeout(r, 100))
    if (retries < 3 && app.log.includes('EADDRINUSE')) {
      app.port = await freePort()
      app.origin = `http://127.0.0.1:${app.port}`
      return app.start(retries + 1)
    }
    assert.match(app.log, /running at/, `server did not start: ${app.log}`)
  }
  app.stop = async () => {
    if (!app.child || app.child.exitCode !== null || app.child.signalCode !== null) return
    app.child.kill('SIGTERM')
    await once(app.child, 'exit')
  }
  app.restart = async () => {
    await app.stop()
    await app.start()
  }
  app.fetch = (path, init) => fetch(app.origin + path, { redirect: 'manual', ...init })
  app.get = async (path) => (await app.fetch(path)).text()
  app.post = (path, fields = {}, origin = app.origin) =>
    app.fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(origin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields).toString(),
    })
  app.email = (id, over = {}) =>
    app.fetch('/webhooks/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SECRET}` },
      body: JSON.stringify({ messageId: id, from: 'Bank <info@seabank.co.id>', subject: `[UJI] Transaksi ${id}`, text: '[UJI] isi email', ...over }),
    })
  t.after(() => app.stop())
  await app.start()
  return app
}

// ---------------------------------------------------------------- Alat bantu membaca halaman

const plain = (html) =>
  html.replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const main = (html) => /<main[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? ''
// Teks dari satu butir daftar yang memuat `needle`.
const itemWith = (html, needle) => plain(html.split('<li').find((part, i) => i > 0 && part.includes(needle)) ?? '')
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const monthNow = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7)
const expenses = (html) => /<dt>Expenses<\/dt><dd>([^<]*)<\/dd>/.exec(html)?.[1]

const trx = (over = {}) => ({ tanggal: '2026-03-10', jam: '12:00', jumlah: '25.000', arah: 'keluar', merchant: '[UJI] Toko', ...over })
const addExpense = (app, amount, over = {}) => app.post('/transactions', trx({ tanggal: `${monthNow()}-01`, jumlah: amount, ...over }))

// Jumlah notifikasi di menu samping, dibaca dari teks untuk pembaca layar. 0 kalau tidak ada.
const bellCount = (html) => Number(/Notifications<span class="hitung"[^>]*>\d+<\/span><span class="sr">, (\d+) new/.exec(html)?.[1] ?? 0)

// Email yang menunggu di Review: webhook, lalu model membacanya sebagai transaksi.
const TRANSACTION = (over = {}) =>
  JSON.stringify({ transaksi: true, jumlah: 25000, arah: 'keluar', merchant: '[UJI] Warung', tanggal: '2026-03-12', jam: '07:45', akun: '[UJI] Dompet', ...over })
let emailCounter = 0
async function queueReview(app, model, count, over = {}) {
  model.status = 200
  model.content = TRANSACTION(over)
  for (let i = 0; i < count; i++) assert.equal((await app.email(`bb-tinjau-${++emailCounter}`)).status, 200)
  const res = await app.post('/review/read')
  assert.equal(res.status, 303)
  return res.headers.get('location')
}

// ---------------------------------------------------------------- Transaksi: partisi dan nilai batas

test('BB-30 amount partitions (TR-01, TR-02): valid forms are saved, each invalid class is refused with its input kept', async (t) => {
  const app = await boot(t)
  const valid = [['1', 'Rp1'], ['25000', 'Rp25.000'], ['25.000', 'Rp25.000'], ['Rp25.000', 'Rp25.000'], ['999.999.999.999', 'Rp999.999.999.999']]
  for (const [i, [typed, shown]] of valid.entries()) {
    const res = await app.post('/transactions', trx({ jumlah: typed, merchant: `[UJI] sah ${i}` }))
    assert.equal(res.status, 303, `valid ${typed}`)
    assert.match(await app.get('/transactions?month=2026-03'), new RegExp(`\\[UJI\\] sah ${i}[\\s\\S]*?${escapeRe(shown)}`), typed)
  }
  const invalid = ['0', '', '-5', '25,000', '25,5', 'abc', '1.000.000.000.000']
  for (const [i, typed] of invalid.entries()) {
    const res = await app.post('/transactions', trx({ jumlah: typed, merchant: `[UJI] salah ${i}` }))
    assert.equal(res.status, 400, `invalid "${typed}"`)
    const html = await res.text()
    assert.match(html, /aria-invalid="true"/, `message tied to its field for "${typed}"`)
    assert.match(html, new RegExp(`value="${escapeRe(typed)}"`), `typed value kept for "${typed}"`)
  }
  assert.doesNotMatch(await app.get('/transactions?month=2026-03'), /\[UJI\] salah/, 'nothing invalid was saved')
})

test('BB-31 date and time partitions (TR-04): real dates and times are saved, impossible ones are refused', async (t) => {
  const app = await boot(t)
  const validDates = ['2026-01-01', '2026-02-28', '2028-02-29', '2026-12-31']
  for (const date of validDates) assert.equal((await app.post('/transactions', trx({ tanggal: date, merchant: `[UJI] tgl ${date}` }))).status, 303, date)
  const invalidDates = ['2026-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '2026-04-31', 'abc', '']
  for (const date of invalidDates) assert.equal((await app.post('/transactions', trx({ tanggal: date, merchant: '[UJI] tgl salah' }))).status, 400, `date "${date}"`)
  for (const time of ['00:00', '23:59']) assert.equal((await app.post('/transactions', trx({ jam: time, merchant: `[UJI] jam ${time}` }))).status, 303, time)
  for (const time of ['24:00', '12:60', '99:99', 'abc', '']) assert.equal((await app.post('/transactions', trx({ jam: time, merchant: '[UJI] jam salah' }))).status, 400, `time "${time}"`)
  for (const direction of ['lain', '']) assert.equal((await app.post('/transactions', trx({ arah: direction, merchant: '[UJI] arah salah' }))).status, 400, `direction "${direction}"`)
  assert.equal((await app.post('/transactions', trx({ merchant: '' }))).status, 400, 'a merchant is required')
  const all = (await app.get('/transactions?month=2028-02')) + (await app.get('/transactions?month=2026-12'))
  assert.match(all, /\[UJI\] tgl 2028-02-29/)
  assert.doesNotMatch(main(all), /\[UJI\] (?:tgl|jam|arah) salah/)
})

test('BB-32 a month is counted in WIB, so the turn of a month and of a year follows Jakarta time (TR-05)', async (t) => {
  const app = await boot(t)
  // 31 Desember 17:00 UTC sudah 1 Januari di WIB.
  await app.post('/transactions', trx({ tanggal: '2026-01-01', jam: '00:30', merchant: '[UJI] awal tahun' }))
  await app.post('/transactions', trx({ tanggal: '2025-12-31', jam: '23:59', merchant: '[UJI] akhir tahun' }))
  await app.post('/transactions', trx({ tanggal: '2026-01-31', jam: '23:59', merchant: '[UJI] akhir bulan' }))
  await app.post('/transactions', trx({ tanggal: '2026-02-01', jam: '00:00', merchant: '[UJI] awal bulan' }))
  const month = async (m) => main(await app.get(`/transactions?month=${m}`))
  const [dec, jan, feb] = [await month('2025-12'), await month('2026-01'), await month('2026-02')]
  assert.match(dec, /akhir tahun/); assert.doesNotMatch(dec, /awal tahun/)
  assert.match(jan, /awal tahun/); assert.match(jan, /akhir bulan/); assert.doesNotMatch(jan, /akhir tahun|awal bulan/)
  assert.match(feb, /awal bulan/); assert.doesNotMatch(feb, /akhir bulan/)
  // Kalender yang sama dipakai halaman Overview.
  assert.equal(expenses(await app.get('/?month=2026-01')), 'Rp50.000')
})

test('BB-33 direction is shown by a sign and a word, not by colour (TR-31), and the Overview totals follow it (TR-40)', async (t) => {
  const app = await boot(t)
  await app.post('/transactions', trx({ arah: 'keluar', jumlah: '30.000', merchant: '[UJI] Belanja' }))
  await app.post('/transactions', trx({ arah: 'masuk', jumlah: '100.000', merchant: '[UJI] Gaji' }))
  const list = await app.get('/transactions?month=2026-03')
  assert.match(list, /Income <\/span>\+Rp100\.000/)
  assert.match(list, /Expense <\/span>−Rp30\.000/)
  const overview = await app.get('/?month=2026-03')
  assert.equal(expenses(overview), 'Rp30.000')
  assert.match(overview, /<dt>Income<\/dt><dd>Rp100\.000<\/dd>/)
  assert.match(overview, /<dt>Cash flow<\/dt><dd>(?:<span class="sr">[^<]*<\/span>)?\+?Rp70\.000/)
})

// ---------------------------------------------------------------- Accounts

test('BB-34 account form partitions (AK-12): opening balance forms, name length from the form, a name used twice', async (t) => {
  const app = await boot(t)
  const form = await app.get('/accounts/new')
  const nameInput = /<input[^>]*name="nama"[^>]*>/.exec(form)[0]
  const maxlength = Number(/maxlength="(\d+)"/.exec(nameInput)?.[1])
  assert.ok(maxlength > 0, 'the form states its name limit')

  const validBalances = ['', '0', '1.250.000', '-50.000', '−50.000']
  for (const [i, balance] of validBalances.entries()) {
    assert.equal((await app.post('/accounts', { nama: `[UJI] Akun ${i}`, saldo_awal: balance })).status, 303, `balance "${balance}"`)
  }
  for (const balance of ['1,5', 'abc', '--5', '-', '1.25']) {
    const res = await app.post('/accounts', { nama: '[UJI] Akun salah', saldo_awal: balance })
    assert.equal(res.status, 400, `balance "${balance}"`)
    assert.match(await res.text(), /aria-invalid="true"/)
  }
  assert.equal((await app.post('/accounts', { nama: '', saldo_awal: '' })).status, 400, 'empty name')
  assert.equal((await app.post('/accounts', { nama: 'a'.repeat(maxlength), saldo_awal: '' })).status, 303, 'name at the limit')
  assert.equal((await app.post('/accounts', { nama: 'a'.repeat(maxlength + 1), saldo_awal: '' })).status, 400, 'name over the limit')
  // Huruf besar dan kecil dianggap sama (AK-01).
  const twice = await app.post('/accounts', { nama: '[uji] AKUN 0', saldo_awal: '' })
  assert.equal(twice.status, 400)
  assert.match(await twice.text(), /already uses that name/)
  assert.doesNotMatch(await app.get('/accounts'), /Akun salah/)
})

test('BB-35 a balance follows its transactions across screens, unset names are offered, and a rename keeps the balance (AK-02, AK-03, AK-10, AK-11)', async (t) => {
  const app = await boot(t)
  await app.post('/accounts', { nama: '[UJI] Dompet', saldo_awal: '50.000' })
  await app.post('/transactions', trx({ akun: '[uji] DOMPET', jumlah: '20.000', merchant: '[UJI] Beli' }))
  await app.post('/transactions', trx({ akun: '[UJI] Dompet', jumlah: '100.000', arah: 'masuk', merchant: '[UJI] Terima' }))
  await app.post('/transactions', trx({ akun: '[UJI] Bank Baru', jumlah: '5.000', merchant: '[UJI] Lain' }))

  let accounts = await app.get('/accounts')
  assert.match(itemWith(accounts, '[UJI] Dompet'), /2 transactions Rp130\.000/, 'opening 50.000 + 100.000 - 20.000, matched without case')
  assert.match(plain(main(accounts)), /Total balance Rp130\.000/)
  assert.match(plain(main(accounts)), /Not set up yet/)
  assert.match(accounts, /href="\/accounts\/new\?name=%5BUJI%5D%20Bank%20Baru"/)

  // Mengikuti tautan: formulir terisi nama itu. Setelah disimpan, ia pindah dari "Not set up yet".
  const prefilled = await app.get('/accounts/new?name=%5BUJI%5D%20Bank%20Baru')
  assert.match(prefilled, /value="\[UJI\] Bank Baru"/)
  await app.post('/accounts', { nama: '[UJI] Bank Baru', saldo_awal: '' })
  accounts = await app.get('/accounts')
  assert.doesNotMatch(plain(main(accounts)), /Not set up yet/)
  assert.match(itemWith(accounts, '[UJI] Bank Baru'), /1 transaction Minus −Rp5\.000/)

  // Mengganti nama: transaksinya ikut, saldonya tetap.
  const id = /href="\/accounts\/(\d+)"[^>]*>\s*<span>\s*<span class="subjek">\[UJI\] Dompet</.exec(accounts)[1]
  assert.equal((await app.post(`/accounts/${id}`, { nama: '[UJI] Dompet Baru', saldo_awal: '50.000' })).status, 303)
  accounts = await app.get('/accounts')
  assert.match(itemWith(accounts, '[UJI] Dompet Baru'), /2 transactions Rp130\.000/)
  assert.doesNotMatch(plain(main(accounts)), /Not set up yet/, 'the old name left no orphan transactions')

  // Saldo awal minus: tanda minus tertulis dan ada kata untuk pembaca layar (AK-10).
  await app.post('/accounts', { nama: '[UJI] Kartu', saldo_awal: '-50.000' })
  const card = itemWith(await app.get('/accounts'), '[UJI] Kartu')
  assert.match(card, /Minus/)
  assert.match(card, /−Rp50\.000/)
})

// ---------------------------------------------------------------- Budgets

test('BB-36 budget form partitions and which categories are offered (AG-13, AG-14)', async (t) => {
  const app = await boot(t)
  assert.match(plain(main(await app.get('/budgets'))), /categor/i, 'with no categories it explains what to do first')
  assert.match(await app.get('/budgets'), /href="\/settings"/, 'and points to Settings')

  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/settings/categories', { nama: '[UJI] Parkir' })
  assert.match(await app.get('/budgets'), /href="\/budgets\/new"/, 'no budgets yet: Add budget is offered')
  const options = async () => [...(await app.get('/budgets/new')).matchAll(/<option value="(\d+)">([^<]*)<\/option>/g)].map((m) => ({ id: m[1], name: m[2] }))
  const [food, parking] = await options()
  assert.deepEqual([food.name, parking.name], ['[UJI] Makan', '[UJI] Parkir'])

  for (const limit of ['0', '', '-5', '1,5', 'abc']) {
    const res = await app.post('/budgets', { kategori_id: food.id, jumlah: limit })
    assert.equal(res.status, 400, `limit "${limit}"`)
    assert.match(await res.text(), /aria-invalid="true"/)
  }
  assert.equal((await app.post('/budgets', { kategori_id: '99999', jumlah: '1.000' })).status, 400, 'a category that does not exist')
  assert.equal((await app.post('/budgets', { kategori_id: '', jumlah: '1.000' })).status, 400, 'no category picked')
  assert.equal((await app.post('/budgets', { kategori_id: food.id, jumlah: '1' })).status, 303, 'the smallest limit')

  // Kategori yang sudah punya anggaran tidak ditawarkan lagi, dan tidak bisa dipakai dua kali.
  assert.deepEqual((await options()).map((o) => o.name), ['[UJI] Parkir'])
  assert.equal((await app.post('/budgets', { kategori_id: food.id, jumlah: '5.000' })).status, 400)
  assert.equal((await app.post('/budgets', { kategori_id: parking.id, jumlah: '500.000' })).status, 303)
  assert.doesNotMatch(await app.get('/budgets'), /href="\/budgets\/new"/, 'every category has a budget: Add budget is not offered')

  // Mengubah batas dan menghapus anggaran.
  const budgets = await app.get('/budgets')
  const foodBudget = /href="\/budgets\/(\d+)"[\s\S]*?\[UJI\] Makan/.exec(budgets)[1]
  assert.match(await app.get(`/budgets/${foodBudget}`), /Remove budget/)
  assert.equal((await app.post(`/budgets/${foodBudget}`, { jumlah: '0' })).status, 400)
  assert.equal((await app.post(`/budgets/${foodBudget}`, { jumlah: '2.500.000' })).status, 303)
  assert.match(itemWith(await app.get('/budgets'), '[UJI] Makan'), /of Rp2\.500\.000/)
  assert.equal((await app.post(`/budgets/${foodBudget}/delete`)).status, 303)
  assert.doesNotMatch(await app.get('/budgets'), /\[UJI\] Makan<\/span><span class="pengirim">/)
  assert.deepEqual((await options()).map((o) => o.name), ['[UJI] Makan'], 'a removed budget frees its category')
})

// Tabel keputusan: pengeluaran terhadap batas 10.000 menentukan notifikasi yang tampil (NT-01).
test('BB-37 notification level for a budget of Rp10.000: nothing, 75%, 90%, then the whole budget (NT-01, AG-12)', async (t) => {
  const app = await boot(t)
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })
  const spend = (amount) => addExpense(app, amount, { kategori: '1' })
  const state = async () => {
    const html = await app.get('/notifications')
    return { text: plain(main(html)), bell: bellCount(html) }
  }

  await spend('7.499')
  let s = await state()
  assert.match(s.text, /Nothing needs your attention/, '74,99%: below the first level')
  assert.equal(s.bell, 0)

  await spend('1') // 7.500
  s = await state()
  assert.match(s.text, /used 75%/, 'exactly 75%')
  assert.equal(s.bell, 1)

  await spend('1.499') // 8.999
  assert.match((await state()).text, /used 75%/, '89,99% is still the 75% level')

  await spend('1') // 9.000
  s = await state()
  assert.match(s.text, /used 90%/, 'exactly 90%')
  assert.doesNotMatch(s.text, /75%/, 'only the highest level is shown')
  assert.equal(s.bell, 1)

  await spend('999') // 9.999
  assert.match((await state()).text, /used 90%/, '99,99% is still the 90% level')

  await spend('1') // 10.000
  s = await state()
  assert.match(s.text, /whole budget/, 'exactly the limit')
  assert.match(plain(main(await app.get('/budgets'))), /Nothing left this month|Over by/)

  await spend('2.000') // 12.000
  assert.match(plain(main(await app.get('/budgets'))), /Over by Rp2\.000/, 'over the limit is said in words')
  assert.match((await state()).text, /whole budget/)
  // Setiap notifikasi menunjuk halaman tempat bertindak (NT-04).
  assert.match(await app.get('/notifications'), /href="\/budgets"/)
})

test('BB-38 a dismissed notification returns only when it gets worse (NT-10, NT-11)', async (t) => {
  const model = await fakeModel(t)
  const app = await boot(t, { AI_BASE_URL: model.baseUrl, AI_MODEL: 'uji-model' })
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })
  const dismiss = async (key) => assert.equal((await app.post('/notifications/dismiss', { key })).status, 303)
  const shown = async () => plain(main(await app.get('/notifications')))

  // Anggaran: ditutup pada 75%, muncul lagi di 90%, tertutup lagi di 90%, muncul lagi di 100%.
  await addExpense(app, '7.500', { kategori: '1' })
  const key = `budget:1:${monthNow()}`
  assert.match(await app.get('/notifications'), new RegExp(`name="key" value="${key}"`), 'the form names what it dismisses')
  await dismiss(key)
  assert.match(await shown(), /Nothing needs your attention/)
  await addExpense(app, '500', { kategori: '1' }) // 8.000, masih 75%
  assert.match(await shown(), /Nothing needs your attention/, 'same level: stays hidden')
  await addExpense(app, '1.000', { kategori: '1' }) // 9.000
  assert.match(await shown(), /used 90%/, 'a higher level returns')
  await dismiss(key)
  await addExpense(app, '500', { kategori: '1' }) // 9.500, masih 90%
  assert.match(await shown(), /Nothing needs your attention/)
  await addExpense(app, '500', { kategori: '1' }) // 10.000
  assert.match(await shown(), /whole budget/, 'the whole budget returns')

  // Review: ditutup pada 2, tidak muncul saat berkurang atau sama, muncul lagi di 3.
  await dismiss(key)
  await queueReview(app, model, 2)
  assert.match(await shown(), /2 transactions are waiting/)
  await dismiss('review')
  assert.doesNotMatch(await shown(), /transactions? (?:is|are) waiting/, 'dismissed at 2')
  await queueReview(app, model, 1)
  assert.match(await shown(), /3 transactions are waiting/, 'dismissed at 2, now 3: it returns')
})

// ---------------------------------------------------------------- Review dan pembaca AI

test('BB-39 Review states: an email read by AI waits unchecked, then confirm, not-a-transaction with undo, or edit (TA-21, TA-32, TA-33, TA-35)', async (t) => {
  const model = await fakeModel(t)
  const app = await boot(t, { AI_BASE_URL: model.baseUrl, AI_MODEL: 'uji-model' })
  await app.post('/accounts', { nama: '[UJI] Dompet', saldo_awal: '100.000' })

  await app.email('bb-a')
  assert.match(await app.get('/inbox'), /Waiting to be read/)
  assert.match(await queueReviewOnly(app, model), /read=1-0-0/)

  // Menunggu: ada di Review, tetapi tidak dihitung di mana pun (TA-35).
  assert.match(await app.get('/inbox'), /\[UJI\] Transaksi bb-a[\s\S]*?Read/)
  assert.match(plain(main(await app.get('/review'))), /\[UJI\] Warung/)
  assert.doesNotMatch(await app.get('/transactions?month=2026-03'), /\[UJI\] Warung/)
  const overview = await app.get('/?month=2026-03')
  assert.equal(expenses(overview), 'Rp0')
  assert.match(plain(main(overview)), /1 transaction read from email has not been checked yet/)
  assert.match(itemWith(await app.get('/accounts'), '[UJI] Dompet'), /Rp100\.000/, 'the balance has not moved')

  // Konfirmasi: sekarang dihitung di semua tempat.
  const confirm = /action="(\/transactions\/\d+\/confirm)"/.exec(await app.get('/review'))[1]
  assert.equal((await app.post(confirm)).headers.get('location'), '/review?confirmed')
  assert.equal(expenses(await app.get('/?month=2026-03')), 'Rp25.000')
  assert.match(await app.get('/transactions?month=2026-03'), /\[UJI\] Warung/)
  assert.match(itemWith(await app.get('/accounts'), '[UJI] Dompet'), /Rp75\.000/)
  assert.match(plain(main(await app.get('/review'))), /Nothing|no transactions|empty/i)

  // Bukan transaksi: hilang dari antrean, ada tombol Undo, dan Undo mengembalikannya.
  await app.email('bb-b')
  await queueReviewOnly(app, model)
  const reviewHtml = await app.get('/review')
  const notTx = /action="(\/transactions\/\d+\/delete)"/.exec(reviewHtml)[1]
  const after = await app.post(notTx, { from: 'review' })
  assert.equal(after.status, 303)
  const gone = await app.get(after.headers.get('location'))
  assert.doesNotMatch(plain(main(gone)), /\[UJI\] Warung[\s\S]*Confirm/)
  const undo = /action="(\/transactions\/\d+\/restore)"/.exec(gone)?.[1]
  assert.ok(undo, 'an Undo button')
  await app.post(undo, { from: 'review' })
  assert.match(plain(main(await app.get('/review'))), /\[UJI\] Warung/, 'back in the queue')

  // Ubah: menyimpan lewat formulir juga menandainya sudah diperiksa (TA-33).
  const edit = /href="(\/transactions\/\d+\?from=review)"/.exec(await app.get('/review'))[1]
  const form = await app.get(edit)
  const action = /<form[^>]*action="(\/transactions\/[^"]+)"/.exec(form)[1]
  assert.equal((await app.post(action, trx({ merchant: '[UJI] Warung diubah', jumlah: '30.000', tanggal: '2026-03-12', akun: '[UJI] Dompet', from: 'review' }))).status, 303)
  assert.doesNotMatch(plain(main(await app.get('/review'))), /diubah/)
  assert.match(await app.get('/transactions?month=2026-03'), /\[UJI\] Warung diubah/)
  assert.equal(expenses(await app.get('/?month=2026-03')), 'Rp55.000')
})

async function queueReviewOnly(app, model) {
  model.status = 200
  model.content = TRANSACTION()
  const res = await app.post('/review/read')
  assert.equal(res.status, 303)
  return res.headers.get('location')
}

test('BB-40 when the model fails: junk is a failed email, a model that answers with an error stops the read, email headers and the Message-ID are not sent, and the key stays out of pages and the log (TA-03, TA-11, TA-23, TA-24)', async (t) => {
  const model = await fakeModel(t)
  const app = await boot(t, { AI_BASE_URL: model.baseUrl, AI_MODEL: 'uji-model', AI_API_KEY: AI_KEY })

  model.content = 'ini bukan JSON sama sekali'
  await app.email('bb-sampah-id-unik', { headers: { 'x-rahasia-uji': 'nilai-header-uji' } })
  const read = await app.post('/review/read')
  assert.match(read.headers.get('location'), /read=0-0-1/)
  const review = plain(main(await app.get('/review')))
  assert.match(review, /Couldn.t read|could not be read/i)
  assert.match(review, /\[UJI\] Transaksi bb-sampah-id-unik/, 'the failed email is listed')
  assert.match(plain(main(await app.get('/notifications'))), /1 email could not be read/)

  // Yang dikirim ke model: pengirim dan subjek ya, header dan Message-ID tidak.
  const sent = model.requests[0]
  assert.match(sent.body, /seabank\.co\.id/)
  assert.match(sent.body, /\[UJI\] Transaksi bb-sampah-id-unik/)
  assert.doesNotMatch(sent.body, /nilai-header-uji|x-rahasia-uji/)
  assert.doesNotMatch(sent.body, /<bb-sampah-id-unik>|"messageId"/)
  assert.equal(sent.headers.authorization, `Bearer ${AI_KEY}`, 'the key goes only in the header to the model')
  assert.ok(!sent.body.includes(AI_KEY))

  // Model menjawab galat (500): membaca berhenti dan email tetap Waiting to be read.
  model.status = 500
  await app.email('bb-menunggu-1')
  await app.email('bb-menunggu-2')
  const stopped = await app.post('/review/read')
  assert.match(stopped.headers.get('location'), /stopped=ditolak/)
  const inbox = await app.get('/inbox')
  assert.equal((inbox.match(/Waiting to be read/g) ?? []).length, 2, 'both emails wait for the next read')
  assert.match(plain(main(await app.get(stopped.headers.get('location')))), /stopp|could not|rejected/i)

  // Kunci tidak muncul di log atau di halaman mana pun.
  assert.ok(!app.log.includes(AI_KEY))
  for (const path of ['/', '/review', '/inbox', '/settings', '/sources', '/notifications', '/email/1']) {
    assert.ok(!(await app.get(path)).includes(AI_KEY), path)
  }
})

// ---------------------------------------------------------------- Kategori

test('BB-41 category colour and icon partitions (KT-03, KT-12), and a name-only save keeps them', async (t) => {
  const app = await boot(t)
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  const edit = await app.get('/settings/categories/1')
  const icons = [...edit.matchAll(/name="ikon" value="([a-z-]+)"/g)].map((m) => m[1])
  const colours = [...edit.matchAll(/name="warna" value="([^"]*)"/g)].map((m) => m[1])
  assert.ok(icons.length >= 10, 'a fixed list of icons')
  assert.deepEqual(colours, ['1', '2', '3', '4', '5', '6', '7'], 'colours 1 to 7')
  const labelled = [...edit.matchAll(/<label><input type="radio" name="(ikon|warna)"[^>]*\/>(?:<span[^>]*>.*?<\/span>|<svg.*?<\/svg>)([A-Za-z ]+)<\/label>/g)]
  assert.equal(labelled.length, icons.length + colours.length, 'every icon and colour choice has a visible text label')

  const before = await app.get('/settings/categories/1')
  for (const colour of ['0', '8', '07', '1.5', 'abc', '-1']) {
    const res = await app.post('/settings/categories/1', { nama: '[UJI] Makan', ikon: icons[0], warna: colour })
    assert.equal(res.status, 400, `colour "${colour}"`)
    const page = await res.text()
    assert.match(page, /aria-describedby="f-warna-salah"/, `the message for "${colour}" sits next to the colour choice`)
    assert.doesNotMatch(page, /f-nama-salah/, `and not on the name field, for "${colour}"`)
  }
  const wrongIcon = await app.post('/settings/categories/1', { nama: '[UJI] Makan', ikon: 'tidak-ada', warna: '1' })
  assert.equal(wrongIcon.status, 400, 'an icon outside the list')
  assert.match(await wrongIcon.text(), /aria-describedby="f-ikon-salah"/)
  assert.equal(await app.get('/settings/categories/1'), before, 'nothing invalid was saved')

  for (const colour of ['1', '7']) {
    const res = await app.post('/settings/categories/1', { nama: '[UJI] Makan', ikon: icons[2], warna: colour })
    assert.equal(res.headers.get('location'), '/settings?saved', `colour ${colour}`)
  }
  assert.match(plain(main(await app.get('/settings?saved'))), /Saved/)
  const saved = await app.get('/settings/categories/1')
  assert.match(saved, new RegExp(`name="ikon" value="${icons[2]}"[^>]*checked`))
  assert.match(saved, /name="warna" value="7"[^>]*checked/)

  // Hanya nama yang dikirim: ikon dan warna tersimpan tidak berubah.
  assert.equal((await app.post('/settings/categories/1', { nama: '[UJI] Makan besar' })).status, 303)
  const kept = await app.get('/settings/categories/1')
  assert.match(kept, /value="\[UJI\] Makan besar"/)
  assert.match(kept, new RegExp(`name="ikon" value="${icons[2]}"[^>]*checked`))
  assert.match(kept, /name="warna" value="7"[^>]*checked/)
  // Nama kembar ditolak tanpa huruf besar dan kecil.
  await app.post('/settings/categories', { nama: '[UJI] Parkir' })
  assert.equal((await app.post('/settings/categories/2', { nama: '[uji] MAKAN BESAR' })).status, 400)
})

// ---------------------------------------------------------------- Bertahan, aman, dan dikonfigurasi

test('BB-42 accounts, budgets, and dismissed notifications survive a restart (AK-01, AG-01, NT-11)', async (t) => {
  const app = await boot(t)
  await app.post('/accounts', { nama: '[UJI] Dompet', saldo_awal: '50.000' })
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })
  await addExpense(app, '9.500', { kategori: '1', akun: '[UJI] Dompet' })
  const key = `budget:1:${monthNow()}`
  await app.post('/notifications/dismiss', { key })

  await app.restart()
  assert.match(itemWith(await app.get('/accounts'), '[UJI] Dompet'), /Rp40\.500/)
  assert.match(itemWith(await app.get('/budgets'), '[UJI] Makan'), /Rp9\.500 of Rp10\.000/)
  assert.match(plain(main(await app.get('/notifications'))), /Nothing needs your attention/, 'the dismissal was kept')
  await addExpense(app, '500', { kategori: '1' })
  assert.match(plain(main(await app.get('/notifications'))), /whole budget/, 'and it still reacts to a worse state')
})

test('BB-43 the new forms refuse other sites, unknown IDs get a 404, and POST-only routes do not answer GET (TR-50, TR-53)', async (t) => {
  const model = await fakeModel(t)
  const app = await boot(t, { AI_BASE_URL: model.baseUrl, AI_MODEL: 'uji-model' })
  await app.post('/accounts', { nama: '[UJI] Dompet', saldo_awal: '' })
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })
  await app.email('bb-aman')
  await queueReviewOnly(app, model)

  const writes = [
    ['/accounts', { nama: '[UJI] Dari situs lain', saldo_awal: '' }],
    ['/accounts/1', { nama: '[UJI] Diganti', saldo_awal: '' }],
    ['/budgets', { kategori_id: '1', jumlah: '1.000' }],
    ['/budgets/1', { jumlah: '99.999' }],
    ['/budgets/1/delete', {}],
    ['/notifications/dismiss', { key: 'review' }],
    ['/review/read', {}],
    ['/transactions/2/confirm', {}],
    ['/settings/categories/1', { nama: '[UJI] Diganti' }],
  ]
  for (const [path, fields] of writes) {
    assert.equal((await app.post(path, fields, 'http://jahat.example')).status, 403, `other site: ${path}`)
    assert.equal((await app.post(path, fields, null)).status, 403, `no Origin: ${path}`)
  }
  const accounts = await app.get('/accounts')
  assert.match(accounts, /\[UJI\] Dompet/); assert.doesNotMatch(accounts, /Dari situs lain|Diganti/)
  assert.match(await app.get('/budgets'), /of Rp10\.000/)
  assert.match(plain(main(await app.get('/review'))), /\[UJI\] Warung/, 'still waiting, not confirmed')
  assert.match(plain(main(await app.get('/notifications'))), /waiting/, 'not dismissed')

  for (const id of ['9999', 'abc', '0', '-1']) {
    for (const path of [`/accounts/${id}`, `/budgets/${id}`, `/settings/categories/${id}`]) assert.equal((await app.fetch(path)).status, 404, `GET ${path}`)
    for (const path of [`/accounts/${id}`, `/budgets/${id}`, `/budgets/${id}/delete`, `/settings/categories/${id}`, `/transactions/${id}/confirm`]) {
      assert.equal((await app.post(path, { nama: 'x', jumlah: '1', saldo_awal: '' })).status, 404, `POST ${path}`)
    }
  }
  for (const path of ['/notifications/dismiss', '/budgets/1/delete', '/review/read', '/transactions/2/confirm']) {
    assert.equal((await app.fetch(path)).status, 404, `GET ${path}`)
  }
  for (const path of ['/accounts', '/budgets', '/notifications', '/review']) {
    const res = await app.fetch(path, { headers: { Origin: 'https://jahat.example' } })
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/, path)
    assert.equal(res.headers.get('x-frame-options'), 'DENY', path)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path)
    assert.equal(res.headers.get('access-control-allow-origin'), null, path)
  }
})

test('BB-44 names typed by the owner are shown as text on every new page (TR-51)', async (t) => {
  const app = await boot(t)
  const name = '<img src=x onerror=1>[UJI]'
  await app.post('/accounts', { nama: '<script>[UJI]</script>', saldo_awal: '' })
  await app.post('/settings/categories', { nama: name })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })
  await addExpense(app, '8.000', { kategori: '1', akun: '<b>[UJI] akun</b>' })
  for (const path of ['/accounts', '/budgets', '/notifications', '/settings', '/settings/categories/1', '/', '/transactions/new']) {
    const html = await app.get(path)
    assert.doesNotMatch(html, /<script>\[UJI\]|<img src=x|<b>\[UJI\]/, path)
  }
  assert.match(await app.get('/accounts'), /&lt;script&gt;\[UJI\]&lt;\/script&gt;/)
  assert.match(main(await app.get('/notifications')), /&lt;img src=x onerror=1&gt;\[UJI\] has used 75%/)
  // Panelnya ada di setiap halaman dan memakai daftar yang sama, jadi nama itu tidak boleh lolos di sana juga.
  assert.match(await app.get('/accounts'), /<dialog id="notices".*&lt;img src=x onerror=1&gt;\[UJI\] has used 75%.*<\/dialog>/s)
})

test('BB-45 startup settings decide what exists: AI reader, MCP endpoint, and the ignored Gmail environment values (TA-01, GC-01)', async (t) => {
  // Tanpa pengaturan: semuanya tertutup, dan log mengatakannya.
  const bare = await boot(t)
  assert.match(bare.log, /AI_BASE_URL or AI_MODEL is empty: the AI reader is off/)
  assert.match(bare.log, /MCP_TOKEN is empty: the MCP endpoint is closed/)
  assert.match(bare.log, /Gmail is not connected: connect it on the Settings page/)
  assert.doesNotMatch(bare.log, /no longer used/)
  assert.equal((await bare.post('/review/read')).status, 404)
  assert.doesNotMatch(await bare.get('/review'), /action="\/review\/read"/)
  const rpc = (app, token) =>
    app.fetch('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    })
  assert.equal((await rpc(bare, MCP_TOKEN)).status, 404)

  // AI separuh: alamat tanpa nama model tetap mati.
  const half = await boot(t, { AI_BASE_URL: 'http://127.0.0.1:9/v1' })
  assert.match(half.log, /the AI reader is off/)
  assert.equal((await half.post('/review/read')).status, 404)

  // Token MCP terlalu pendek: endpoint tertutup, dan log menyebut batasnya.
  const short = await boot(t, { MCP_TOKEN: 'pendek' })
  assert.match(short.log, /MCP_TOKEN is shorter than 32 characters: the MCP endpoint is closed/)
  assert.equal((await rpc(short, 'pendek')).status, 404)
  assert.ok(!short.log.includes('pendek'), 'a refused token is not written to the log')

  // Token cukup panjang: terbuka, dan hanya untuk token yang benar.
  const open = await boot(t, { MCP_TOKEN })
  assert.equal((await rpc(open, null)).status, 401)
  assert.equal((await rpc(open, 'salah')).status, 401)
  assert.equal((await rpc(open, MCP_TOKEN)).status, 200)
  assert.ok(!open.log.includes(MCP_TOKEN))

  // Alamat dan sandi Gmail di environment tidak dipakai lagi (GC-01): log menyebutnya sekali, tombol tarik tetap tidak ada,
  // tidak ada sambungan keluar, dan sandinya tidak tercatat. Jeda bawaan dibiarkan: penarikan otomatis jalan saat mulai,
  // dan harus diam karena belum ada Gmail yang tersambung (GC-23). Kalau nilai lama masih dibaca, ia akan mencoba masuk.
  const gmail = await boot(t, { GMAIL_USER: 'uji@contoh.test', GMAIL_APP_PASSWORD: GMAIL_PASSWORD })
  assert.match(gmail.log, /GMAIL_USER and GMAIL_APP_PASSWORD are no longer used\. Connect Gmail on the Settings page/)
  assert.match(gmail.log, /Gmail is not connected/)
  assert.doesNotMatch(await gmail.get('/inbox'), /action="\/sync"/)
  assert.equal((await gmail.post('/sync')).status, 404)
  await new Promise((r) => setTimeout(r, 500))
  assert.doesNotMatch(gmail.log, /pull failed|Automatic pull/)
  assert.ok(!gmail.log.includes(GMAIL_PASSWORD))
})

test('BB-46 the MCP tools and the web screens agree: a transaction recorded over MCP appears in the list and the Overview (TR-14, TA-35)', async (t) => {
  const app = await boot(t, { MCP_TOKEN })
  const call = async (method, params) => {
    const res = await app.fetch('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${MCP_TOKEN}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    assert.equal(res.status, 200)
    return (await res.json()).result
  }
  const tools = (await call('tools/list', {})).tools
  assert.equal(tools.length, 5)
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['add_transaction', 'get_email', 'list_emails', 'list_transactions', 'month_summary'])
  const record = { name: 'add_transaction' }
  const summary = { name: 'month_summary' }

  const saved = await call('tools/call', {
    name: record.name,
    arguments: { date: '2026-03-14', time: '09:00', amount: 40000, direction: 'keluar', merchant: '[UJI] Lewat MCP' },
  })
  assert.ok(!saved.isError, JSON.stringify(saved))
  await app.post('/transactions', trx({ tanggal: '2026-03-15', jumlah: '10.000', merchant: '[UJI] Lewat formulir' }))
  assert.match(await app.get('/transactions?month=2026-03'), /\[UJI\] Lewat MCP/)
  assert.equal(expenses(await app.get('/?month=2026-03')), 'Rp50.000')

  const totals = JSON.parse((await call('tools/call', { name: summary.name, arguments: { month: '2026-03' } })).content[0].text)
  assert.equal(totals.outgoing, 50000, 'the tool and the Overview add up the same')
  const bad = await call('tools/call', { name: record.name, arguments: { date: '2026-02-30', time: '09:00', amount: 1, direction: 'keluar', merchant: '[UJI] x' } })
  assert.equal(bad.isError, true, 'an impossible date is refused over MCP too')
  assert.doesNotMatch(await app.get('/transactions?month=2026-02'), /\[UJI\] x/)
})

// Alur dari ujung ke ujung: satu email membuat saldo, anggaran, dan lonceng berubah, masing-masing pada saatnya.
test('BB-47 one email moves the Review count, the account balance, the budget, and the bell in turn (TA-35, AK-02, AG-02, NT-01, NT-20)', async (t) => {
  const model = await fakeModel(t)
  const app = await boot(t, { AI_BASE_URL: model.baseUrl, AI_MODEL: 'uji-model' })
  await app.post('/accounts', { nama: '[UJI] Dompet', saldo_awal: '100.000' })
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })
  const month = monthNow()
  const day = `${month}-01`
  const budgetLine = async () => itemWith(await app.get(`/budgets?month=${month}`), '[UJI] Makan')
  const balance = async () => itemWith(await app.get('/accounts'), '[UJI] Dompet')

  assert.equal(bellCount(await app.get('/')), 0, 'a quiet start')

  // 1. Email dibaca model, belum diperiksa: lonceng menghitung antrean Review, tetapi saldo dan anggaran diam.
  await queueReview(app, model, 1, { jumlah: 9200, tanggal: day, jam: '08:00' })
  assert.equal(bellCount(await app.get('/')), 1)
  assert.match(await balance(), /Rp100\.000/)
  assert.match(await budgetLine(), /Rp0 of Rp10\.000/)

  // 2. Diperiksa dan diberi kategori lewat formulir ubah: saldo turun, anggaran 92%, lonceng berganti dari Review ke anggaran.
  const edit = /href="(\/transactions\/\d+\?from=review)"/.exec(await app.get('/review'))[1]
  const action = /<form[^>]*action="(\/transactions\/[^"]+)"/.exec(await app.get(edit))[1]
  assert.equal((await app.post(action, trx({ tanggal: day, jam: '08:00', jumlah: '9.200', merchant: '[UJI] Warung', akun: '[UJI] Dompet', kategori: '1', from: 'review' }))).status, 303)
  assert.match(await balance(), /Rp90\.800/)
  assert.match(await budgetLine(), /Rp9\.200 of Rp10\.000/)
  const notifications = plain(main(await app.get('/notifications')))
  assert.match(notifications, /used 90%/)
  assert.doesNotMatch(notifications, /transactions? (?:is|are) waiting/, 'nothing waits in Review any more')
  assert.equal(bellCount(await app.get('/')), 1)

  // 3. Ditutup: lonceng kosong. Dihapus lalu dipulihkan: kembali seperti semula.
  await app.post('/notifications/dismiss', { key: `budget:1:${month}` })
  assert.equal(bellCount(await app.get('/')), 0)
  const id = /href="\/transactions\/(\d+)"/.exec(await app.get(`/transactions?month=${month}`))[1]
  await app.post(`/transactions/${id}/delete`, {})
  assert.match(await balance(), /Rp100\.000/, 'a deleted expense gives the money back')
  assert.match(await budgetLine(), /Rp0 of Rp10\.000/)
  await app.post(`/transactions/${id}/restore`, {})
  assert.match(await balance(), /Rp90\.800/)
  assert.equal(bellCount(await app.get('/')), 0, 'the dismissal still holds at the same level')
})

// Tombol tema dari luar: pilihan tersimpan di cookie, berlaku di semua halaman, dan hanya bisa diubah dari aplikasi sendiri.
test('BB-48 Light and Dark: the choice is a cookie that every page follows, and other sites cannot change it', async (t) => {
  const app = await boot(t)
  const themeOf = async (path, cookie) => /<html lang="en"(?: data-theme="(\w+)")?>/.exec((await (await app.fetch(path, cookie ? { headers: { Cookie: cookie } } : undefined)).text()))?.[1]

  assert.equal(await themeOf('/'), undefined, 'no choice yet, so the device decides')

  const res = await app.post('/theme', { mode: 'dark', back: '/accounts' })
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/accounts')
  const cookie = /^(theme=dark)/.exec(res.headers.get('set-cookie'))?.[1]
  assert.ok(cookie, 'the cookie is set')
  assert.match(res.headers.get('set-cookie'), /HttpOnly/)

  for (const path of ['/', '/transactions', '/accounts', '/budgets', '/review', '/inbox', '/sources', '/settings', '/more', '/notifications', '/transactions/new']) {
    assert.equal(await themeOf(path, cookie), 'dark', path)
  }
  assert.equal(await themeOf('/', 'theme=light'), 'light')
  // Pindah ke Light lewat tombol lagi, lalu server dimulai ulang: pilihan ada di browser, bukan di server.
  const light = await app.post('/theme', { mode: 'light', back: '/' })
  assert.match(light.headers.get('set-cookie'), /^theme=light/)
  await app.restart()
  assert.equal(await themeOf('/', 'theme=light'), 'light', 'the choice survives a restart')

  const foreign = await app.post('/theme', { mode: 'dark' }, 'http://jahat.example')
  assert.equal(foreign.status, 403)
  assert.equal(foreign.headers.get('set-cookie'), null)
  assert.equal((await app.post('/theme', { mode: 'dark' }, null)).status, 403, 'a form without Origin is refused')
})

// ---------------------------------------------------------------- Sambungan Gmail lewat login Google (docs/21)

// Google tiruan di mesin ini. Menjawab /token dan /revoke dan mencatat isi permintaannya. Halaman /auth tidak
// perlu: yang diperiksa adalah alamat yang dituju pengalihan, bukan halaman Google.
async function fakeGoogle(t) {
  const google = { requests: [], tokenStatus: 200 }
  const idToken = (email) => `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.x`
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      const form = Object.fromEntries(new URLSearchParams(body))
      google.requests.push({ path: req.url, form })
      res.setHeader('content-type', 'application/json')
      res.statusCode = req.url === '/token' ? google.tokenStatus : 200
      res.end(
        req.url === '/token'
          ? JSON.stringify(google.tokenStatus === 200 ? { access_token: 'akses-uji', refresh_token: GOOGLE_REFRESH, id_token: idToken('uji@contoh.test') } : { error: 'invalid_grant' })
          : '{}',
      )
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  google.baseUrl = `http://127.0.0.1:${server.address().port}`
  t.after(() => server.close())
  return google
}

test('BB-49 Connect Gmail end to end: sign-in, return, pull button, restart, disconnect, and no secret anywhere (GC-01 to GC-30)', async (t) => {
  const google = await fakeGoogle(t)
  // Jeda 0: tanpa penarikan otomatis. Saat mulai, penarik akan masuk ke imap.gmail.com yang sungguhan dengan alamat
  // karangan ini begitu Gmail tersambung, dan tes tidak boleh menjangkau layanan luar. Penarikan itu sendiri
  // diuji dengan sesi surat tiruan di WB-277.
  const app = await boot(t, { GOOGLE_BASE_URL: google.baseUrl, SYNC_INTERVAL_MINUTES: '0' })
  const everyPage = ['/', '/inbox', '/settings', '/sources', '/review', '/more', '/accounts', '/budgets', '/notifications']
  const leaks = async () => {
    for (const path of everyPage) {
      const html = await app.get(path)
      for (const secret of [GOOGLE_SECRET, GOOGLE_REFRESH, GOOGLE_CODE]) assert.ok(!html.includes(secret), `${path} leaks a secret`)
    }
    for (const secret of [GOOGLE_SECRET, GOOGLE_REFRESH, GOOGLE_CODE]) assert.ok(!app.log.includes(secret), 'the log leaks a secret')
  }
  const connect = async (fields = { client_id: GOOGLE_CLIENT, client_secret: GOOGLE_SECRET }) => {
    const res = await app.post('/gmail/connect', fields)
    assert.equal(res.status, 303)
    return new URL(res.headers.get('location'))
  }

  // Sebelum tersambung: kartunya ada, tombol tarik dan /sync tidak ada.
  assert.match(await app.get('/settings'), /name="client_secret"/)
  assert.doesNotMatch(await app.get('/inbox'), /action="\/sync"/)
  assert.equal((await app.post('/sync')).status, 404)

  // Tombol: pengalihan ke Google dengan state, PKCE, dan alamat kembali di alamat aplikasi ini.
  const auth = await connect()
  assert.equal(`${auth.origin}${auth.pathname}`, `${google.baseUrl}/auth`)
  const q = Object.fromEntries(auth.searchParams)
  assert.equal(q.redirect_uri, `${app.origin}/gmail/callback`)
  assert.equal(q.client_id, GOOGLE_CLIENT)
  assert.equal(q.code_challenge_method, 'S256')
  assert.equal(q.scope, 'https://mail.google.com/ openid email')
  assert.ok(!auth.search.includes(GOOGLE_SECRET))
  assert.deepEqual(google.requests, [], 'nothing is sent to Google until the owner returns')

  // Kembali dengan state yang salah, tanpa state, atau penolakan: tidak tersambung.
  for (const query of [`code=${GOOGLE_CODE}&state=salah`, `code=${GOOGLE_CODE}`, `error=access_denied&state=salah`]) {
    const res = await app.fetch(`/gmail/callback?${query}`)
    assert.equal(res.headers.get('location'), '/settings?gmail=mismatch#gmail', query)
  }
  assert.doesNotMatch(await app.get('/inbox'), /action="\/sync"/)
  assert.deepEqual(google.requests, [])

  // Kembali dengan benar: kode ditukar di server, dengan rahasia klien dan verifier yang cocok dengan tantangan.
  const back = await app.fetch(`/gmail/callback?code=${GOOGLE_CODE}&state=${q.state}`)
  assert.equal(back.headers.get('location'), '/settings?gmail=connected#gmail')
  const [exchange] = google.requests
  assert.equal(exchange.path, '/token')
  assert.equal(exchange.form.client_secret, GOOGLE_SECRET)
  assert.equal(exchange.form.code, GOOGLE_CODE)
  assert.equal(createHash('sha256').update(exchange.form.code_verifier).digest('base64url'), q.code_challenge)
  assert.equal(exchange.form.redirect_uri, q.redirect_uri)

  // Langsung berlaku tanpa memulai ulang (GC-17). Alamat tampil, rahasia dan token tidak.
  assert.match(await app.get('/inbox'), /action="\/sync"/)
  const settings = await app.get('/settings?gmail=connected')
  assert.match(settings, /Connected as <strong>uji@contoh\.test<\/strong>/)
  assert.match(settings, /Gmail is connected\./)
  assert.doesNotMatch(settings, /name="client_secret"/)
  await leaks()

  // Alamat yang sama tidak bisa dipakai dua kali (GC-12).
  const replay = await app.fetch(`/gmail/callback?code=${GOOGLE_CODE}&state=${q.state}`)
  assert.equal(replay.headers.get('location'), '/settings?gmail=mismatch#gmail')
  assert.equal(google.requests.length, 1)
  assert.match(await app.get('/inbox'), /action="\/sync"/, 'a replay does not disconnect')

  // Tersimpan di database, jadi bertahan setelah aplikasi dimulai ulang.
  await app.restart()
  assert.match(await app.get('/settings'), /Connected as <strong>uji@contoh\.test<\/strong>/)
  assert.match(app.log, /SYNC_INTERVAL_MINUTES is 0: emails are pulled only with the button/)
  assert.ok(!app.log.includes('uji@contoh.test'), 'the address is not written to the log')
  await leaks()

  // Memutus: Google diminta mencabut token, kartu kembali ke formulir dengan rahasia yang masih tersimpan.
  const off = await app.post('/gmail/disconnect')
  assert.equal(off.headers.get('location'), '/settings?gmail=disconnected#gmail')
  assert.deepEqual(google.requests.at(-1), { path: '/revoke', form: { token: GOOGLE_REFRESH } })
  const after = await app.get('/settings')
  assert.match(after, /name="client_secret"/)
  assert.match(after, /Saved\. Leave empty to keep it\./)
  assert.doesNotMatch(await app.get('/inbox'), /action="\/sync"/)
  assert.equal((await app.post('/sync')).status, 404)
  await app.restart()
  assert.match(app.log, /Gmail is not connected: connect it on the Settings page/)

  // Menyambung lagi dengan kolom rahasia kosong memakai yang tersimpan (GC-04).
  const again = await connect({ client_id: GOOGLE_CLIENT, client_secret: '' })
  await app.fetch(`/gmail/callback?code=${GOOGLE_CODE}&state=${again.searchParams.get('state')}`)
  assert.equal(google.requests.at(-1).form.client_secret, GOOGLE_SECRET)
  assert.match(await app.get('/inbox'), /action="\/sync"/)

  // Google menolak penukaran: tidak tersambung, dan pesannya jelas.
  await app.post('/gmail/disconnect')
  google.tokenStatus = 400
  const refused = await connect()
  const res = await app.fetch(`/gmail/callback?code=${GOOGLE_CODE}&state=${refused.searchParams.get('state')}`)
  assert.equal(res.headers.get('location'), '/settings?gmail=failed#gmail')
  assert.match(await app.get('/settings?gmail=failed'), /Google answered, but without what Wragad needs/)
  assert.doesNotMatch(await app.get('/inbox'), /action="\/sync"/)
  assert.match(app.log, /Gmail sign-in failed: Google answered invalid_grant/)
  await leaks()

  // Tiga formulir hanya diterima dari halaman aplikasi ini.
  assert.equal((await app.post('/gmail/connect', { client_id: 'x', client_secret: 'y' }, 'http://jahat.example')).status, 403)
  assert.equal((await app.post('/gmail/disconnect', {}, null)).status, 403)
})

// Panel notifikasi dari luar (docs/22): daftar, angka di lonceng, dan Dismiss yang kembali ke halaman asal.
test('BB-50 the Notifications panel is on every page with the same list, and Dismiss returns to the page it was pressed on (PN-01, PN-03, PN-04, PN-05)', async (t) => {
  const app = await boot(t)
  const panel = (html) => /<dialog\b[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? ''
  await app.post('/settings/categories', { nama: '[UJI] Makan' })
  await app.post('/budgets', { kategori_id: '1', jumlah: '10.000' })

  let html = await app.get('/accounts')
  assert.match(plain(panel(html)), /^Notifications Nothing needs your attention Budgets reaching/, 'nothing yet')
  assert.equal(bellCount(html), 0)

  // Anggaran 75%: daftarnya ada di panel setiap halaman, angkanya di lonceng, dan tujuan kembalinya halaman itu sendiri.
  await addExpense(app, '7.500', { kategori: '1' })
  for (const path of ['/', '/transactions', '/transactions?month=2026-01', '/accounts', '/budgets', '/settings', '/more']) {
    html = await app.get(path)
    assert.match(plain(panel(html)), /\[UJI\] Makan has used 75% of its budget/, path)
    assert.equal(bellCount(html), 1, path)
    assert.match(panel(html), new RegExp(`name="back" value="${escapeRe(path)}"`), path)
  }

  // Halaman jawaban sebuah POST yang gagal (nama terlalu panjang) tidak punya alamat yang bisa dibuka lagi: /settings/name
  // hanya menerima POST. Dismiss dari panelnya harus berakhir di halaman yang ada, bukan di "Page not found".
  const failedForm = await app.post('/settings/name', { nama: 'x'.repeat(61) })
  assert.equal(failedForm.status, 400)
  const backFromFailed = /name="back" value="([^"]*)"/.exec(panel(await failedForm.text()))?.[1]
  assert.equal(backFromFailed, '/', 'Dismiss on a failed form goes to the Overview')
  assert.equal((await app.fetch(backFromFailed)).status, 200)

  // Dismiss dari panel membawa pemilik kembali ke halaman tadi, dan panel serta angkanya ikut kosong.
  const key = `budget:1:${monthNow()}`
  const dismissed = await app.post('/notifications/dismiss', { key, back: '/budgets' })
  assert.equal(dismissed.status, 303)
  assert.equal(dismissed.headers.get('location'), '/budgets')
  html = await app.get('/budgets')
  assert.match(plain(panel(html)), /Nothing needs your attention/)
  assert.equal(bellCount(html), 0)

  // Tujuan di luar aplikasi tidak diikuti, dan situs lain tidak bisa menutup notifikasi.
  for (const back of ['//jahat.example', 'https://jahat.example/', '/\\jahat.example']) {
    const bad = await app.post('/notifications/dismiss', { key, back })
    assert.equal(bad.headers.get('location'), '/', back)
  }
  assert.equal((await app.post('/notifications/dismiss', { key, back: '/' }, 'http://jahat.example')).status, 403)
  // Halaman Notifications tetap ada dengan daftar yang sama.
  assert.equal((await app.fetch('/notifications')).status, 200)
})
