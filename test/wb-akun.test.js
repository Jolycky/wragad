// White box: layar Accounts (docs/18-spec-accounts.md). Rute dipanggil lewat app.request dengan SQLite
// sungguhan di folder sementara. Semua nama dan jumlah adalah data uji berlabel [UJI].
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { parseBalance } from '../dist/money.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'

function setup() {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  const app = createApp(() => ({ store, webhookSecret: undefined, allowedHosts: ['localhost'] }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, fields = {}) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN },
      body: new URLSearchParams(fields).toString(),
    })
  return { store, get, post }
}

const NOW = '2026-01-02T04:00:00.000Z'
const tx = (over = {}) => ({
  occurredAt: '2026-01-02T03:00:00.000Z', amount: 10000, direction: 'keluar', merchant: '[UJI] Toko',
  account: null, categoryId: null, note: null, source: 'manual', ...over,
})

test('WB-220 opening balance: empty is zero, a minus sign is allowed, commas and words are rejected', () => {
  assert.equal(parseBalance(''), 0)
  for (const zero of ['0', '00', '-0']) assert.equal(parseBalance(zero), 0, zero)
  assert.equal(parseBalance('1.250.000'), 1250000)
  assert.equal(parseBalance('-1.500.000'), -1500000)
  assert.equal(parseBalance('−500'), -500)
  for (const bad of ['1,5', 'satu', '--5', '-', '1.25']) assert.equal(parseBalance(bad), null, bad)
})

test('WB-221 balance: opening balance plus checked income minus checked expenses, matched without case (AK-02)', async () => {
  const { store } = setup()
  assert.equal(await store.addAccount('[UJI] Dompet', 50000, '2026-01-01T00:00:00.000Z'), true)
  assert.equal(await store.addAccount('[uji] dompet', 0, '2026-01-01T00:00:00.000Z'), false, 'names are unique without case')
  await store.addTransaction(tx({ account: '[UJI] DOMPET', amount: 20000 }), NOW)
  await store.addTransaction(tx({ account: '[UJI] Dompet', amount: 100000, direction: 'masuk' }), NOW)
  // Yang menunggu di Tinjau dan yang dihapus tidak dihitung.
  await store.addTransaction(tx({ account: '[UJI] Dompet', amount: 7000, status: 'perlu_ditinjau' }), NOW)
  const gone = await store.addTransaction(tx({ account: '[UJI] Dompet', amount: 9000 }), NOW)
  await store.setTransactionDeleted(gone, '2026-01-03T00:00:00.000Z')
  await store.addTransaction(tx({ account: '[UJI] Bank Contoh' }), NOW)
  const [account] = await store.listAccounts()
  assert.deepEqual({ ...account }, { id: 1, name: '[UJI] Dompet', openingBalance: 50000, count: 2, balance: 130000 })
  assert.deepEqual((await store.listUnsetAccounts()).map((u) => ({ ...u })), [{ name: '[UJI] Bank Contoh', count: 1 }])
})

test('WB-222 Accounts screen: empty state, then total, list, negative balance in text, and names not set up (AK-10, AK-11, AK-13)', async () => {
  const { store, get } = setup()
  const empty = await (await get('/accounts')).text()
  assert.match(empty, /<h2>No accounts yet<\/h2>/)
  assert.match(empty, /<a class="tombol" href="\/accounts\/new">Add account<\/a>/)

  await store.addAccount('[UJI] Kartu', -300000, '2026-01-01T00:00:00.000Z')
  await store.addAccount('[UJI] Dompet', 100000, '2026-01-01T00:00:00.000Z')
  await store.addTransaction(tx({ account: '[UJI] Ojek Contoh' }), NOW)
  const html = await (await get('/accounts')).text()
  assert.match(html, /<div class="angka utama"><dt>Total balance<\/dt><dd><span class="jumlah"><span class="sr">Minus <\/span>−Rp200\.000<\/span><\/dd>/)
  const rows = [...html.matchAll(/<a href="\/accounts\/(\d+)"><span><span class="subjek">([^<]+)<\/span><span class="pengirim">([^<]+)<\/span><\/span><span class="sisi"><span class="jumlah">(.*?)<\/span><\/span><\/a>/g)]
  assert.deepEqual(rows.map((m) => [m[1], m[2], m[3], m[4]]), [
    ['2', '[UJI] Dompet', '0 transactions', 'Rp100.000'],
    ['1', '[UJI] Kartu', '0 transactions', '<span class="sr">Minus </span>−Rp300.000'],
  ])
  assert.match(html, /<h2>Not set up yet<\/h2>/)
  assert.match(html, /<a href="\/accounts\/new\?name=%5BUJI%5D%20Ojek%20Contoh"><span><span class="subjek">\[UJI\] Ojek Contoh<\/span>/)
  // Dari daftar itu, formulir tambah terisi namanya.
  assert.match(await (await get('/accounts/new?name=%5BUJI%5D%20Ojek%20Contoh')).text(), /value="\[UJI\] Ojek Contoh"/)
  // Di HP, Accounts dibuka lewat More.
  assert.match(html, /<a href="\/more" aria-current="page">/)
})

test('WB-223 adding and editing an account: saved, wrong input rejected, a rename moves its transactions (AK-03, AK-12)', async () => {
  const { store, get, post } = setup()
  assert.equal((await post('/accounts', { nama: '[UJI] Dompet', saldo_awal: '' })).status, 303)
  assert.match(await (await get('/accounts?saved')).text(), /Account saved\./)
  const twin = await post('/accounts', { nama: '[uji] DOMPET', saldo_awal: '5' })
  assert.equal(twin.status, 400)
  assert.match(await twin.text(), /id="f-nama-salah">Fix this: Another account already uses that name\./)
  const wrong = await post('/accounts', { nama: '', saldo_awal: '1,5' })
  assert.equal(wrong.status, 400)
  const text = await wrong.text()
  assert.match(text, /Not saved\. 2 fields need fixing\./)
  assert.match(text, /id="f-saldo_awal-salah">Fix this: Write a whole number of rupiah/)

  await store.addTransaction(tx({ account: '[UJI] Dompet', amount: 4000 }), NOW)
  assert.match(await (await get('/accounts/1')).text(), /<h1>Edit account<\/h1>/)
  assert.equal((await post('/accounts/1', { nama: '[UJI] Dompet Baru', saldo_awal: '-1.000' })).status, 303)
  const [account] = await store.listAccounts()
  assert.deepEqual([account.name, account.openingBalance, account.count, account.balance], ['[UJI] Dompet Baru', -1000, 1, -5000])
  assert.equal((await store.listTransactions('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z'))[0].account, '[UJI] Dompet Baru')
  assert.match(await (await get('/accounts/1')).text(), /value="-1\.000"/)
  assert.equal((await get('/accounts/99')).status, 404)
  assert.equal((await post('/accounts/99', { nama: 'x' })).status, 404)
})

test('WB-224 the transaction form suggests the set-up account names (AK-14)', async () => {
  const { store, get } = setup()
  assert.doesNotMatch(await (await get('/transactions/new')).text(), /<datalist/)
  await store.addAccount('[UJI] Dompet', 0, '2026-01-01T00:00:00.000Z')
  const html = await (await get('/transactions/new')).text()
  assert.match(html, /<input type="text" autocomplete="off" maxlength="100" value="" list="daftar-akun"/)
  assert.match(html, /<datalist id="daftar-akun"><option value="\[UJI\] Dompet"><\/option><\/datalist>/)
})
