// White box: cabang yang belum dilewati tes lain. Daftarnya diambil dari laporan coverage per cabang
// (node --test --experimental-test-coverage --test-reporter=lcov), lalu tiap cabang yang punya akibat
// untuk pemakai diberi satu pernyataan. Semua nama dan jumlah adalah data uji berlabel [UJI].
import assert from 'node:assert/strict'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { AiUnavailable, createAiReader, parseReply, readPending } from '../dist/ai.js'
import { createApp } from '../dist/app.js'
import { openImap } from '../dist/imap.js'
import { handleMcp } from '../dist/mcp.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { createSync, readLastSync } from '../dist/sync.js'
import { exportTraining, parseCsv, toCsv } from '../scripts/ekspor-latih.mjs'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'
const NOW = '2026-01-02T04:00:00.000Z'

function setup(extra = {}, wrap = (store) => store) {
  const store = wrap(sqliteStore(join(tempDir(), 'uji.db'), './migrations'))
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'], ...extra }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, fields = {}) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN },
      body: new URLSearchParams(fields).toString(),
    })
  return { store, app, get, post }
}

const saveEmail = (store, over = {}) =>
  store.saveEmail({
    messageId: '<m1@bank.test>', receivedAt: '2026-01-02T01:00:00.000Z', sender: '[UJI] Bank <info@bank.test>',
    envelopeSender: null, subject: '[UJI] subjek', text: '[UJI] isi email', html: null, headersJson: '{}', size: 10, ...over,
  })

// ---------------------------------------------------------------- Accounts

test('WB-240 an account name over the limit, a taken name on edit, and unknown IDs are all refused (AK-03, AK-12)', async () => {
  const { store, get, post } = setup()
  await store.addAccount('[UJI] Dompet', 0, NOW)
  await store.addAccount('[UJI] Bank Contoh', 0, NOW)

  const tooLong = await post('/accounts', { nama: 'x'.repeat(101), saldo_awal: '' })
  assert.equal(tooLong.status, 400)
  assert.match(await tooLong.text(), /Use at most 100 characters\./)

  // Mengganti nama menjadi nama akun lain ditolak, dan tidak ada yang berubah.
  const taken = await post('/accounts/2', { nama: '[UJI] Dompet', saldo_awal: '' })
  assert.equal(taken.status, 400)
  assert.match(await taken.text(), /Another account already uses that name\./)
  assert.deepEqual((await store.listAccounts()).map((a) => a.name), ['[UJI] Bank Contoh', '[UJI] Dompet'])

  assert.equal(await store.updateAccount(999, '[UJI] Hantu', 0), false, 'unknown account')
  for (const id of ['999', 'abc', '0', '-1']) {
    assert.equal((await get(`/accounts/${id}`)).status, 404, `GET ${id}`)
    assert.equal((await post(`/accounts/${id}`, { nama: 'x', saldo_awal: '' })).status, 404, `POST ${id}`)
  }
})

test('WB-241 the account edit page shows a positive, a negative, and a zero opening balance as typed (AK-12)', async () => {
  const { store, get } = setup()
  await store.addAccount('[UJI] Plus', 1250000, NOW)
  await store.addAccount('[UJI] Minus', -50000, NOW)
  await store.addAccount('[UJI] Nol', 0, NOW)
  const value = async (id) => {
    const input = /<input[^>]*name="saldo_awal"[^>]*>/.exec(await (await get(`/accounts/${id}`)).text())?.[0]
    return /value="([^"]*)"/.exec(input)?.[1]
  }
  assert.equal(await value(1), '1.250.000')
  assert.equal(await value(2), '-50.000')
  assert.equal(await value(3), '')
  // Tanpa ?name= formulir akun baru kosong.
  const fresh = /<input[^>]*name="nama"[^>]*>/.exec(await (await get('/accounts/new')).text())?.[0]
  assert.equal(/value="([^"]*)"/.exec(fresh)?.[1], '')
})

// ---------------------------------------------------------------- Budgets

test('WB-242 a second budget for the same category, and unknown budget IDs, are refused (AG-13)', async () => {
  const { store, get, post } = setup()
  await store.addCategory('[UJI] Makan')
  const [category] = await store.listCategories()
  assert.equal((await post('/budgets', { kategori_id: String(category.id), jumlah: '500.000' })).status, 303)

  // Kategori yang sudah punya anggaran tidak ada lagi di pilihan, jadi formulir menolaknya sebagai pilihan lain.
  const twice = await post('/budgets', { kategori_id: String(category.id), jumlah: '700.000' })
  assert.equal(twice.status, 400)
  assert.match(await twice.text(), /Pick one of the categories in the list\./)
  assert.equal(await store.addBudget(category.id, 700000, NOW), false, 'the database also refuses a second budget')

  for (const id of ['999', 'abc', '0']) {
    assert.equal((await get(`/budgets/${id}`)).status, 404, `GET ${id}`)
    assert.equal((await post(`/budgets/${id}`, { jumlah: '1.000' })).status, 404, `POST ${id}`)
    assert.equal((await post(`/budgets/${id}/delete`)).status, 404, `DELETE ${id}`)
  }
})

test('WB-254 a budget save that loses a race to another save shows a message on the category field (AG-13)', async () => {
  // Pilihan kategori diperiksa sebelum menyimpan. Kalau permintaan lain menyimpan lebih dulu di antaranya,
  // addBudget mengembalikan false dan formulir menjelaskannya.
  const { store, post } = setup({}, (s) => ({ ...s, addBudget: async () => false }))
  await store.addCategory('[UJI] Makan')
  const [category] = await store.listCategories()
  const lost = await post('/budgets', { kategori_id: String(category.id), jumlah: '500.000' })
  assert.equal(lost.status, 400)
  assert.match(await lost.text(), /That category already has a budget\./)
})

// ---------------------------------------------------------------- Senders and Settings

test('WB-243 a provider cannot be renamed to a taken domain, and defaults say whether anything was restored', async () => {
  const { store, post } = setup()
  const base = { acceptWords: '', rejectWords: '', active: true }
  await store.addProvider({ name: '[UJI] A', domain: 'a.test', ...base })
  await store.addProvider({ name: '[UJI] B', domain: 'b.test', ...base })

  const taken = await post('/sources/2', { nama: '[UJI] B', domain: 'a.test', aktif: 'ya' })
  assert.equal(taken.status, 400)
  assert.match(await taken.text(), /Another sender already uses this domain\./)
  assert.equal((await post('/sources/2', { nama: '', domain: 'b.test' })).status, 400, 'an invalid form is not saved')

  // Bawaan belum dipasang: dipulihkan. Sesudahnya tidak ada yang kurang, jadi alamatnya tanpa ?defaults.
  const first = await post('/sources/defaults')
  assert.equal(first.headers.get('location'), '/sources?defaults')
  const second = await post('/sources/defaults')
  assert.equal(second.headers.get('location'), '/sources')
})

test('WB-244 category rules: a twin name, a long name, a taken rename, and an unknown ID', async () => {
  const { store, get, post } = setup()
  await store.addCategory('[UJI] Makan')
  await store.addCategory('[UJI] Parkir')

  const twin = await post('/settings/categories', { nama: '[uji] MAKAN' })
  assert.equal(twin.status, 400)
  assert.match(await twin.text(), /A category with that name already exists\./)
  const long = await post('/settings/categories', { nama: 'x'.repeat(61) })
  assert.equal(long.status, 400)
  assert.match(await long.text(), /Use at most 60 characters\./)

  const [makan, parkir] = await store.listCategories()
  const renamed = await post(`/settings/categories/${parkir.id}`, { nama: '[UJI] Makan' })
  assert.equal(renamed.status, 400)
  assert.match(await renamed.text(), /Another category already uses that name\./)
  assert.equal((await store.listCategories()).length, 2)

  assert.equal((await get('/settings/categories/999')).status, 404)
  assert.equal((await get('/settings/categories/abc')).status, 404)
  assert.ok(makan.id)
})

// ---------------------------------------------------------------- Review and AI

test('WB-245 Review notices and read summary come from the address, and unknown values are ignored (TA-30..TA-37)', async () => {
  const ai = { model: 'uji-model', read: async () => ({ kind: 'bukan', reason: '[UJI]' }) }
  const { get } = setup({ ai })
  assert.match(await (await get('/review?restored')).text(), /restored|back/i)
  // Ringkasan baca: hanya "koneksi" dan "ditolak" yang dikenali sebagai alasan berhenti.
  const known = await (await get('/review?read=1-2-3&stopped=koneksi')).text()
  const odd = await (await get('/review?read=1-2-3&stopped=lain')).text()
  assert.notEqual(known, odd, 'a known reason changes the page')
  assert.equal(((await get('/review?read=abc')).status), 200, 'a broken summary is ignored')
  // Tidak ada email menunggu: halaman menyebut model yang akan membaca.
  assert.match(await (await get('/review')).text(), /uji-model/)
})

test('WB-246 reading one email: unknown IDs get a 404, a model failure is reported, any other error is not hidden (TA-40..TA-43)', async (t) => {
  const unavailable = { model: 'm', read: async () => { throw new AiUnavailable('koneksi', 'down') } }
  const crashing = { model: 'm', read: async () => { throw new Error('bug') } }
  t.mock.method(console, 'error', () => {})

  const a = setup({ ai: unavailable })
  await saveEmail(a.store)
  assert.equal((await a.post('/email/999/read')).status, 404)
  assert.equal((await a.post('/email/abc/read')).status, 404)
  const failed = await a.post('/email/1/read')
  assert.equal(failed.status, 303)
  assert.equal(failed.headers.get('location'), '/email/1?ai=koneksi')

  const b = setup({ ai: crashing })
  await saveEmail(b.store)
  assert.equal((await b.post('/email/1/read')).status, 500, 'a bug is not turned into a friendly message')

  const c = setup({ ai: unavailable })
  assert.equal((await c.post('/transactions/abc/confirm')).status, 404)

  // Membaca banyak email sekaligus: kegagalan model berhenti dengan rapi, sebuah bug tidak disembunyikan.
  const d = setup()
  await saveEmail(d.store)
  await assert.rejects(readPending(d.store, crashing), /bug/)
  assert.equal((await d.store.getEmail(1)).status, 'baru', 'the email stays unread')
})

test('WB-247 the model reply: broken JSON, no reason, wrong shape, and an oversized or non-text reply (TA-20..TA-26)', async () => {
  const email = { receivedAt: NOW, sender: '[UJI]', subject: null, text: null, html: null }
  assert.equal(parseReply('{ not json }', email).reason, 'The model reply is not complete JSON.')
  assert.equal(parseReply('{"transaksi": false}', email).reason, 'The model gave no reason.')
  assert.equal(parseReply('{"transaksi": false, "alasan": "null"}', email).reason, 'The model gave no reason.', 'the text "null" is empty')

  const config = { baseUrl: 'http://model.test/v1', apiKey: undefined, model: 'uji-model' }
  const reply = (fetchFn) => createAiReader(config, fetchFn).read({ ...email, id: 1 })
  // Isi 200 yang bukan JSON dan JSON tanpa choices sama-sama jawaban yang tidak dikenal.
  const notJson = await reply(async () => new Response('<html>[UJI] gateway</html>'))
  assert.equal(notJson.reason, 'The model reply is empty or has an unknown shape.')
  const noChoices = await reply(async () => Response.json({ choices: [] }))
  assert.equal(noChoices.reason, 'The model reply is empty or has an unknown shape.')
  // Jawaban tanpa badan sama sekali (misalnya 204) juga bentuk yang tidak dikenal.
  const noBody = await reply(async () => new Response(null, { status: 200 }))
  assert.equal(noBody.reason, 'The model reply is empty or has an unknown shape.')
  // Fetch yang gagal dengan nilai yang bukan Error tetap menjadi AiUnavailable dengan teksnya.
  await assert.rejects(reply(async () => { throw 'putus' }), (err) => err instanceof AiUnavailable && err.message === 'putus')
  // Jawaban yang lebih besar dari batas ditolak tanpa dibaca habis.
  const huge = new Response(new Blob(['x'.repeat(2_000_000)]))
  await assert.rejects(reply(async () => huge), (err) => err instanceof AiUnavailable && err.reason === 'ditolak')
})

// ---------------------------------------------------------------- Mail pull

const IMAP = { host: 'surat.test', port: 993, user: 'uji@contoh.test', accessToken: 'token-akses-uji' }
function imapClient(over = {}) {
  const calls = []
  const client = {
    usable: true,
    on() {},
    async connect() {},
    async list() { return [{ path: 'INBOX' }] },
    async getMailboxLock(path) { return { path, release: () => calls.push('release') } },
    async search() { return [1] },
    async *fetch() { yield over.envelope ?? {} },
    async fetchOne() { return 'fetchOne' in over ? over.fetchOne : { source: Buffer.from('[UJI]') } },
    async logout() {},
    close: () => calls.push('close'),
  }
  Object.assign(client, over.client)
  return { client, calls }
}

test('WB-248 an envelope with missing parts becomes nulls and zeros, and a missing email body is an error', async () => {
  const before = Date.now()
  const session = await openImap(IMAP, () => imapClient().client)
  const [envelope] = await session.list(['bank.test'], new Date())
  assert.deepEqual([envelope.messageId, envelope.from, envelope.subject, envelope.size], [null, null, null, 0])
  assert.ok(Date.parse(envelope.receivedAt) >= before, 'a missing date becomes now')

  const empty = await openImap(IMAP, () => imapClient({ fetchOne: false }).client)
  await assert.rejects(empty.fetchRaw(7), /Email with UID 7 could not be fetched/)
})

test('WB-249 if opening the mailbox fails after connecting, the connection is closed before the error goes up', async () => {
  const { client, calls } = imapClient({
    client: { getMailboxLock: async () => { throw new Error('NO [CANNOT] Mailbox is locked') } },
  })
  await assert.rejects(openImap(IMAP, () => client), /Mailbox is locked/)
  assert.deepEqual(calls, ['close'])
  // Nilai yang bukan Error juga dilaporkan dengan teksnya.
  const odd = imapClient({ client: { connect: async () => { throw 'tidak terjangkau' } } })
  await assert.rejects(openImap(IMAP, () => odd.client), (err) => err.reason === 'koneksi' && err.message === 'tidak terjangkau')
})

test('WB-250 pulling: emails without From, Message-ID, or envelope data, a failure that is not an Error, and a junk last-pull record', async (t) => {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  await store.addProvider({ name: '[UJI] Bank', domain: 'bank.test', acceptWords: '', rejectWords: '', active: true })
  for (const p of await store.listProviders()) if (p.domain !== 'bank.test') await store.updateProvider(p.id, { ...p, active: false })
  const raw = (text) => new TextEncoder().encode(text)
  const session = {
    async list() {
      return [
        // Isi kecil, tanpa Message-ID dan tanpa From di isinya: pengirim dan subjek diambil dari amplop.
        { uid: 1, messageId: null, from: 'info@bank.test', subject: '[UJI] Dari amplop', receivedAt: '2026-01-30T01:00:00.000Z', size: 10 },
        // Terlalu besar dan tanpa subjek: hanya amplop yang disimpan.
        { uid: 2, messageId: null, from: 'info@bank.test', subject: null, receivedAt: '2026-01-29T01:00:00.000Z', size: 6_000_000 },
      ]
    },
    async fetchRaw() { return raw('Content-Type: text/plain\r\n\r\n[UJI] isi') },
    async close() { throw 'tutup gagal' },
  }
  t.mock.method(console, 'error', () => {})
  // Tanpa opsi now: jam sistem dipakai.
  const result = await createSync(store, async () => session, { sinceDays: 30 })()
  assert.deepEqual([result.ok, result.added, result.headerOnly], [true, 1, 1])
  assert.deepEqual((await store.listEmails()).map((e) => e.subject ?? null), ['[UJI] Dari amplop', null])

  // Kegagalan membuka sesi yang bukan Error tetap tercatat sebagai kegagalan lain.
  const odd = await createSync(store, async () => { throw 'aneh' }, { sinceDays: 30 })()
  assert.deepEqual([odd.ok, odd.reason], [false, 'lain'])

  // Catatan penarikan terakhir yang bukan objek dianggap belum pernah menarik.
  for (const junk of ['null', '5', '"teks"']) {
    await store.setSetting('sinkron_terakhir', junk)
    assert.equal(await readLastSync(store), null, junk)
  }
})

// ---------------------------------------------------------------- Pages, menu, and MCP

test('WB-251 if counting for the menu fails, the page still opens with no counts and the cause is logged', async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  const { get } = setup({}, (store) => ({
    ...store,
    listBudgets: async () => { throw new Error('no such table: anggaran') },
  }))
  const response = await get('/accounts')
  assert.equal(response.status, 200)
  assert.match(await response.text(), /<h1>Accounts<\/h1>/)
  assert.match(String(logged.mock.calls[0].arguments[0]), /Could not count items for the menu/)
})

test('WB-252 an email without a subject has a title, and the last pull note uses plural wording for header-only emails', async () => {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  await saveEmail(store, { subject: null })
  const sync = async () => ({})
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'], sync }))
  assert.match(await (await app.request(`${ORIGIN}/email/1`)).text(), /<title>[^<]*\(no subject\)/)

  await store.setSetting('sinkron_terakhir', JSON.stringify({ ok: true, at: NOW, added: 0, known: 0, headerOnly: 2, more: true }))
  const inbox = await (await app.request(`${ORIGIN}/inbox`)).text()
  assert.match(inbox, /2 emails were too large/)
  assert.match(inbox, /Some older emails have not been pulled yet/)
})

test('WB-253 MCP: the summary defaults to the current WIB month, and an HTML-only email is read as HTML', async () => {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  await saveEmail(store, { text: null, html: '<p>[UJI] hanya HTML</p>' })
  const app = createApp(() => ({
    store, webhookSecret: undefined, allowedHosts: ['localhost'], mcpToken: 'token-uji', mcp: (request) => handleMcp(store, request),
  }))
  const call = async (name, args) => {
    const response = await app.request(`${ORIGIN}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer token-uji' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    })
    return JSON.parse((await response.json()).result.content[0].text)
  }
  const now = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7)
  assert.equal((await call('month_summary', {})).month, now)
  assert.match((await call('get_email', { id: 1 })).text, /<p>\[UJI\] hanya HTML<\/p>/)
})

// ---------------------------------------------------------------- Training export

test('WB-255 CSV: a last row without a line break is kept, missing values become empty cells, and a failed write leaves no temp file', async () => {
  assert.deepEqual(parseCsv(''), [])
  assert.deepEqual(parseCsv('a,b'), [['a', 'b']], 'no final line break')
  assert.deepEqual(parseCsv('a,b\n'), [['a', 'b']], 'a final line break adds no empty row')
  assert.deepEqual(parseCsv('a,'), [['a', '']], 'a trailing comma is an empty cell')
  assert.equal(toCsv([[null, undefined, 'x']]), '"","","x"\n')

  const dir = tempDir()
  const dbPath = join(dir, 'uji.db')
  sqliteStore(dbPath, './migrations')
  // Berkas sementara dengan nama yang akan dipakai sudah ada, jadi penulisan 'wx' gagal. Galatnya naik,
  // dan berkas sementara itu dibersihkan.
  const out = join(dir, 'email.csv')
  const temp = `${out}.${process.pid}.baru`
  writeFileSync(temp, 'sisa')
  assert.throws(() => exportTraining(dbPath, out), /EEXIST/)
  assert.deepEqual(readdirSync(dir).filter((name) => name.endsWith('.baru')), [])
  assert.equal(existsSync(out), false, 'no half-written CSV')
})

test('WB-256 the Transactions list puts same-day transactions in one card and different days in separate cards', async () => {
  const { store, get } = setup()
  const tx = (over) => ({ occurredAt: '2026-01-10T03:00:00.000Z', amount: 1000, direction: 'keluar', merchant: '[UJI] Toko', account: null, categoryId: null, note: null, source: 'manual', ...over })
  await store.addTransaction(tx(), NOW)
  await store.addTransaction(tx({ amount: 2500, occurredAt: '2026-01-10T05:00:00.000Z' }), NOW)
  await store.addTransaction(tx({ amount: 4000, occurredAt: '2026-01-11T03:00:00.000Z' }), NOW)
  const html = await (await get('/transactions?month=2026-01')).text()
  assert.equal([...html.matchAll(/<h2 class="hari">/g)].length, 2, 'two days, two cards')
  assert.match(html, /Spent Rp3\.500/)
  assert.match(html, /Spent Rp4\.000/)
}) 
