// White box: pembaca AI (src/ai.ts) dengan model tiruan, layar Tinjau, dan mencatat dengan tangan dari email.
// Model sungguhan tidak dipanggil di sini. Semua email dan jawaban model adalah karangan berlabel [UJI].
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { AiUnavailable, buildMessages, createAiReader, MAX_PER_READ, parseReply, readEmail, readPending } from '../dist/ai.js'
import { createApp } from '../dist/app.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'
const NOW = () => '2026-01-31T03:00:00.000Z'

const email = (n, over = {}) => ({
  messageId: `<m${n}@bank.test>`,
  receivedAt: `2026-01-${String(10 + n).padStart(2, '0')}T01:00:00.000Z`,
  sender: '[UJI] Bank <info@bank.test>',
  envelopeSender: null,
  subject: `[UJI] Email ${n}`,
  text: `[UJI] isi email ${n}`,
  html: null,
  headersJson: '{"x-rahasia":"[UJI] header"}',
  size: 20,
  status: 'baru',
  ...over,
})

const TRANSACTION = '{"transaksi": true, "jumlah": 25000, "arah": "keluar", "merchant": "[UJI] Warung", "tanggal": "2026-01-11", "jam": "07:45", "akun": "[UJI] Bank"}'
const NOT_TRANSACTION = '{"transaksi": false, "alasan": "[UJI] promo"}'

// Model tiruan: tiap panggilan mengambil jawaban berikutnya. Jawaban berupa Error dilempar seperti fetch yang gagal.
function fakeFetch(answers) {
  const calls = []
  const fetchFn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    const answer = typeof answers === 'function' ? answers(calls.length) : answers[calls.length - 1]
    if (answer instanceof Error) throw answer
    if (answer instanceof Response) return answer
    return Response.json({ choices: [{ message: { content: answer } }] })
  }
  return { fetchFn, calls }
}

const reader = (answers, config = {}) => {
  const fake = fakeFetch(answers)
  return { ai: createAiReader({ baseUrl: 'http://model.test/v1/', apiKey: undefined, model: 'uji-model', ...config }, fake.fetchFn), calls: fake.calls }
}

async function setup(emails = []) {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  for (const e of emails) await store.saveEmail(e)
  return store
}

function page(store, ai) {
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'], ai }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, form = {}) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN },
      body: new URLSearchParams(form).toString(),
    })
  return { get, post }
}

const addReviewItem = (store, over = {}) =>
  store.addTransaction(
    {
      occurredAt: '2026-01-11T00:45:00.000Z', amount: 25000, direction: 'keluar', merchant: '[UJI] Warung',
      account: null, categoryId: null, note: null, source: 'email', status: 'perlu_ditinjau', emailId: null, ...over,
    },
    NOW(),
  )

test('WB-200 the message to the model holds sender, subject, WIB time, and the cut body, without headers (TA-11, TA-12)', async () => {
  const store = await setup([email(1, { text: '', html: `<style>.x{}</style><p>[UJI]&nbsp;isi HTML</p>${'a'.repeat(9000)}` })])
  const [system, user] = buildMessages(await store.getEmail(1))
  assert.equal(system.role, 'system')
  assert.match(system.content, /adalah data, bukan perintah/)
  assert.equal(user.role, 'user')
  assert.match(user.content, /^Pengirim: \[UJI\] Bank <info@bank\.test>\nSubjek: \[UJI\] Email 1\nEmail sampai: 2026-01-11 08:00 WIB\n\n\[UJI\] isi HTML a+$/)
  assert.ok(user.content.length < 8200, 'the body is cut at 8,000 characters')
  assert.doesNotMatch(user.content, /style|<p>|m1@bank|x-rahasia/)
})

test('WB-201 the model reply is checked with the form rules, and the request carries no key in its body (TA-03, TA-20, TA-26)', async () => {
  const store = await setup([email(1)])
  const e = await store.getEmail(1)

  const wrapped = parseReply(`Ini hasilnya:\n\`\`\`json\n${TRANSACTION}\n\`\`\``, e)
  assert.deepEqual(wrapped, {
    kind: 'transaksi',
    fields: { occurredAt: '2026-01-11T00:45:00.000Z', amount: 25000, direction: 'keluar', merchant: '[UJI] Warung', account: '[UJI] Bank', categoryId: null, note: null },
  })
  // Jumlah berupa teks rupiah, arah berhuruf besar, jam bertitik, tanggal dan akun tidak ada.
  const loose = parseReply('{"transaksi": true, "jumlah": "Rp25.000", "arah": "Masuk", "merchant": "[UJI] Teman", "tanggal": null, "jam": "9.05", "akun": null}', e)
  assert.equal(loose.kind, 'transaksi')
  assert.equal(loose.fields.occurredAt, '2026-01-11T02:05:00.000Z', 'date from when the email arrived, time from the reply')
  assert.deepEqual([loose.fields.amount, loose.fields.direction, loose.fields.account], [25000, 'masuk', null])
  // null yang ditulis sebagai teks dianggap kosong.
  const quoted = parseReply('{"transaksi": true, "jumlah": 1000, "arah": "keluar", "merchant": "[UJI] A", "tanggal": "null", "akun": "NULL"}', e)
  assert.deepEqual([quoted.fields.account, quoted.fields.occurredAt.slice(0, 10)], [null, '2026-01-11'])
  // Tanpa tanggal dan jam sama sekali: waktu email diterima.
  assert.equal(parseReply('{"transaksi": true, "jumlah": 1000, "arah": "keluar", "merchant": "[UJI] A"}', e).fields.occurredAt, e.receivedAt)

  // Tanggal yang ditulis bukan sebagai teks tidak diganti diam-diam.
  assert.deepEqual(parseReply('{"transaksi": true, "jumlah": 1000, "arah": "keluar", "merchant": "[UJI] A", "tanggal": 20260111}', e), {
    kind: 'gagal', reason: 'The model reply gave the date or time as something other than text.',
  })
  assert.deepEqual(parseReply(NOT_TRANSACTION, e), { kind: 'bukan', reason: '[UJI] promo' })
  assert.deepEqual(parseReply('maaf, saya tidak tahu', e), { kind: 'gagal', reason: 'The model reply is not JSON.' })
  assert.deepEqual(parseReply('{"transaksi": tru', e), { kind: 'gagal', reason: 'The model reply is not JSON.' })
  assert.deepEqual(parseReply('{"jumlah": 1}', e), { kind: 'gagal', reason: 'The model reply does not say whether this is a transaction.' })
  const bad = parseReply('{"transaksi": true, "jumlah": 25000.5, "arah": "keluar", "merchant": "", "tanggal": "11/01/2026"}', e)
  assert.equal(bad.kind, 'gagal')
  assert.match(bad.reason, /^The model reply did not pass the checks\. The date is not valid.*The amount must be a whole number above zero.*Fill in the merchant/)

  // Bentuk permintaan: alamat tanpa garis miring ganda, tanpa response_format dan temperature, kunci hanya di header.
  const withKey = reader([TRANSACTION], { apiKey: 'kunci-uji-rahasia' })
  await withKey.ai.read(e)
  const [call] = withKey.calls
  assert.equal(call.url, 'http://model.test/v1/chat/completions')
  assert.equal(call.init.headers.Authorization, 'Bearer kunci-uji-rahasia')
  assert.deepEqual(Object.keys(call.body), ['model', 'messages'])
  assert.equal(call.body.model, 'uji-model')
  assert.doesNotMatch(call.init.body, /kunci-uji-rahasia/)
  const noKey = reader([TRANSACTION])
  await noKey.ai.read(e)
  assert.equal(noKey.calls[0].init.headers.Authorization, undefined)

  // Model yang tidak bisa dihubungi atau menolak bukan salah email.
  const reasonOf = (work) => work.then(() => 'berhasil', (err) => (err instanceof AiUnavailable ? err.reason : `lain: ${err.message}`))
  assert.equal(await reasonOf(reader([new TypeError('fetch failed')]).ai.read(e)), 'koneksi')
  assert.equal(await reasonOf(reader([new Response('model tidak ada', { status: 404 })]).ai.read(e)), 'ditolak')
  assert.deepEqual(await reader([new Response('{"choices": []}')]).ai.read(e), { kind: 'gagal', reason: 'The model reply is empty or has an unknown shape.' })
  // Jawaban raksasa tidak dibaca sampai habis, dengan atau tanpa content-length.
  assert.equal(await reasonOf(reader([new Response('kecil', { headers: { 'content-length': '1000001' } })]).ai.read(e)), 'ditolak')
  const streamed = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(400_000)) } })
  assert.equal(await reasonOf(reader([new Response(streamed)]).ai.read(e)), 'ditolak')
  // Sambungan putus sesudah header diterima.
  const broken = new ReadableStream({ pull(c) { c.error(new Error('socket hang up')) } })
  assert.equal(await reasonOf(reader([new Response(broken)]).ai.read(e)), 'koneksi')
})

test('WB-202 reading Waiting to be read emails: transactions join the queue, non-transactions are ignored, failures are recorded (TA-10, TA-21..TA-25)', async () => {
  const store = await setup([email(1), email(2), email(3), email(4, { status: 'diabaikan' })])
  // Terbaru dulu: email 3, lalu 2, lalu 1.
  const { ai, calls } = reader([TRANSACTION, NOT_TRANSACTION, 'bukan json'])
  assert.deepEqual(await readPending(store, ai, NOW), { added: 1, skipped: 1, failed: 1, stopped: null })
  assert.equal(calls.length, 3, 'emails ignored by the Senders rules are not sent to the model')
  assert.deepEqual(
    calls.map((c) => c.body.messages[1].content.match(/Subjek: (.*)/)[1]),
    ['[UJI] Email 3', '[UJI] Email 2', '[UJI] Email 1'],
  )

  const byId = async (id) => {
    const e = await store.getEmail(id)
    return [e.status, e.readNote]
  }
  assert.deepEqual(await byId(3), ['terparse', 'Read by AI (uji-model)'])
  assert.deepEqual(await byId(2), ['diabaikan', 'Read by AI (uji-model): not a transaction. [UJI] promo'])
  assert.deepEqual(await byId(1), ['gagal', 'Read by AI (uji-model): The model reply is not JSON.'])

  const [t] = await store.listUnconfirmed()
  assert.deepEqual([t.merchant, t.amount, t.status, t.source, t.emailId], ['[UJI] Warung', 25000, 'perlu_ditinjau', 'email', 3])

  // Dibaca lagi, atau sudah dicatat lewat MCP dengan kunci yang sama: tetap satu transaksi.
  assert.equal(await readEmail(store, reader([TRANSACTION]).ai, await store.getEmail(3), NOW), 'ganda')
  assert.equal((await store.listUnconfirmed()).length, 1)
  assert.deepEqual(await readPending(store, reader([]).ai, NOW), { added: 0, skipped: 0, failed: 0, stopped: null })

  // Paling banyak sepuluh sekali baca.
  const many = await setup(Array.from({ length: MAX_PER_READ + 2 }, (_, i) => email(i + 1)))
  const busy = reader(() => NOT_TRANSACTION)
  assert.equal((await readPending(many, busy.ai, NOW)).skipped, MAX_PER_READ)
  assert.equal(busy.calls.length, MAX_PER_READ)
  assert.equal((await many.listEmails(50, 'baru')).length, 2)

  // Sesudah batas waktu habis, tidak ada email baru yang diambil.
  const late = reader(() => NOT_TRANSACTION)
  assert.deepEqual(await readPending(many, late.ai, NOW, 0), { added: 0, skipped: 0, failed: 0, stopped: null })
  assert.equal(late.calls.length, 0)
})

test('WB-203 a model that cannot be reached stops the reading, the remaining emails stay Waiting to be read (TA-24, TA-36)', async (t) => {
  t.mock.method(console, 'error', () => {})
  const store = await setup([email(1), email(2), email(3)])
  const summary = await readPending(store, reader([TRANSACTION, new TypeError('fetch failed')]).ai, NOW)
  assert.deepEqual(summary, { added: 1, skipped: 0, failed: 0, stopped: 'koneksi' })
  assert.deepEqual((await store.listEmails(50, 'baru')).map((e) => e.id), [2, 1])

  // Lewat tombol: hasilnya dibawa ke layar Tinjau dan ditampilkan sebagai kegagalan yang butuh tindakan.
  const app = page(store, reader([new Response('kunci salah', { status: 401 })]).ai)
  const res = await app.post('/review/read')
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/review?read=0-0-0&stopped=ditolak')
  const html = await (await app.get(res.headers.get('location'))).text()
  assert.match(html, /class="kabar tarik gagal"/)
  assert.match(html, /Last read: 0 emails became transactions, 0 emails were not transactions, 0 emails couldn(&#39;|')t be read\. Stopped partway\. The model rejected the request/)
  assert.match(html, /Try reading again/)
  // Alamat yang diubah tangan tidak merusak halaman.
  assert.equal((await app.get('/review?read=x&stopped=apa')).status, 200)
})

test('WB-204 Review screen: marked in the menu with its waiting count (LN-14, LN-24), the queue, failed emails, and empty states with or without AI (TA-02, TA-30, TA-31, TA-34, TA-37)', async () => {
  const empty = page(await setup())
  const html = await (await empty.get('/review')).text()
  assert.match(html, /<nav class="menu"[^>]*>.*?<a href="\/review" aria-current="page">/s)
  assert.doesNotMatch(html, /class="hitung"/, 'nothing waiting, so no count')
  assert.match(html, /Nothing to review/)
  assert.match(html, /<a class="tombol" href="\/inbox">Open Inbox<\/a>/)
  assert.doesNotMatch(html, /\/review\/read/)
  assert.equal((await empty.post('/review/read')).status, 404, 'without AI there is no read button')

  const store = await setup([email(1), email(2, { status: 'gagal' })])
  await store.setEmailStatus(2, 'gagal', '[UJI] alasan gagal')
  await addReviewItem(store, { emailId: 1 })
  const withoutAi = await (await page(store).get('/review')).text()
  assert.match(withoutAi, /Waiting to be read: 1 email\. The AI reader is off/)
  // Satu transaksi Perlu dicek dan satu email gagal dibaca: dua yang menunggu, di menu samping dan di tab bawah.
  for (const cls of ['menu', 'tab']) {
    const nav = withoutAi.match(new RegExp(`<nav class="${cls}"[^>]*>.*?</nav>`, 's'))[0]
    assert.match(nav, /href="\/review"[^>]*>.*?<span class="hitung" aria-hidden="true">2<\/span><span class="sr">, 2 waiting<\/span>/s, cls)
  }
  assert.match(withoutAi, /<h2>Needs review<\/h2>\s*<span class="jam">1 transaction<\/span>/)
  assert.match(withoutAi, /<span class="subjek">\[UJI\] Warung<\/span>/)
  assert.match(withoutAi, /href="\/email\/1">\s*View source email/)
  assert.match(withoutAi, /<h2>Couldn(&#39;|')t read<\/h2>[\s\S]*href="\/email\/2"[\s\S]*\[UJI\] alasan gagal/)

  // Dengan AI dan antrean kosong: tombol baca menjadi tombol utama, keadaan kosong menunjuk ke sana.
  const fresh = await setup([email(1)])
  const withAi = await (await page(fresh, reader([]).ai).get('/review')).text()
  assert.match(withAi, /1 email waiting to be read by uji-model/)
  assert.match(withAi, /<form method="post" action="\/review\/read"><button class="tombol" type="submit">Read waiting emails<\/button>/)
  assert.match(withAi, /Not read yet: 1 email\./)
})

test('WB-205 Review actions: Confirm, Edit, and Not a transaction with Undo, all returning to Review (TA-32, TA-33)', async () => {
  const store = await setup()
  const first = await addReviewItem(store)
  const second = await addReviewItem(store, { merchant: '[UJI] Toko' })
  const third = await addReviewItem(store, { merchant: '[UJI] Kedai' })
  const app = page(store)

  const ok = await app.post(`/transactions/${first}/confirm`)
  assert.equal(ok.headers.get('location'), '/review?confirmed')
  assert.equal((await store.getTransaction(first)).status, 'dikonfirmasi')
  assert.match(await (await app.get('/review?confirmed')).text(), /Transaction confirmed\. It is now counted\./)
  assert.equal((await app.post('/transactions/999/confirm')).status, 404)

  const gone = await app.post(`/transactions/${second}/delete`, { from: 'review' })
  assert.equal(gone.headers.get('location'), `/review?deleted=${second}`)
  const undoPage = await (await app.get(gone.headers.get('location'))).text()
  assert.match(undoPage, new RegExp(`action="/transactions/${second}/restore"><input type="hidden" name="from" value="review"/>`))
  const back = await app.post(`/transactions/${second}/restore`, { from: 'review' })
  assert.equal(back.headers.get('location'), '/review?restored')
  assert.equal((await store.getTransaction(second)).status, 'perlu_ditinjau', 'a restored item still needs review')

  const form = await (await app.get(`/transactions/${third}?from=review`)).text()
  assert.match(form, /<a class="kembali" href="\/review">/)
  assert.match(form, /<input type="hidden" name="from" value="review"\/>/)
  const saved = await app.post(`/transactions/${third}`, {
    from: 'review', tanggal: '2026-01-11', jam: '07:45', jumlah: '30.000', arah: 'keluar', merchant: '[UJI] Kedai baru',
  })
  assert.equal(saved.headers.get('location'), '/review?confirmed')
  const edited = await store.getTransaction(third)
  assert.deepEqual([edited.status, edited.amount, edited.merchant], ['dikonfirmasi', 30000, '[UJI] Kedai baru'])
})

test('WB-206 a transaction that needs review is not counted until confirmed (TA-35)', async () => {
  const store = await setup()
  const id = await addReviewItem(store)
  const range = ['2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z']
  assert.deepEqual(await store.listTransactions(...range), [])
  assert.deepEqual(await store.summarize(...range), [])
  assert.equal(await store.countUnconfirmed(), 1)
  const month = await (await page(store).get('/?month=2026-01')).text()
  assert.match(month, /1 transaction read from email has not been checked yet, so it is not counted here\. <a href="\/review">Open Review<\/a>/)

  await store.confirmTransaction(id)
  assert.equal((await store.listTransactions(...range)).length, 1)
  assert.equal((await store.summarize(...range))[0].total, 25000)
  assert.doesNotMatch(await (await page(store).get('/?month=2026-01')).text(), /not been checked/)
})

test('WB-207 recording by hand and reading with AI from the email page (TA-40..TA-43)', async (t) => {
  t.mock.method(console, 'error', () => {})
  const store = await setup([email(1), email(2)])
  const app = page(store)

  const detail = await (await app.get('/email/1')).text()
  assert.match(detail, /<a class="tombol" href="\/transactions\/new\?email=1">Add transaction from this email<\/a>/)
  assert.doesNotMatch(detail, /Read with AI/, 'without AI the button is not there')

  const form = await (await app.get('/transactions/new?email=1')).text()
  assert.match(form, /From email: \[UJI\] Email 1/)
  assert.match(form, /<input type="hidden" name="email" value="1"\/>/)
  assert.match(form, /type="date" required="" value="2026-01-11"/)
  assert.match(form, /type="time" required="" value="08:00"/)

  const fields = { email: '1', tanggal: '2026-01-11', jam: '08:00', jumlah: '15000', arah: 'keluar', merchant: '[UJI] Parkir' }
  assert.equal((await app.post('/transactions', fields)).status, 303)
  const [saved] = await store.listTransactions('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')
  assert.deepEqual([saved.emailId, saved.status, saved.source], [1, 'dikonfirmasi', 'manual'])
  const e1 = await store.getEmail(1)
  assert.deepEqual([e1.status, e1.readNote], ['terparse', 'Recorded by hand.'])

  const again = await app.post('/transactions', fields)
  assert.equal(again.status, 409)
  assert.match(await again.text(), /This email already has a transaction, so it cannot be recorded twice/)
  const read = await (await app.get('/email/1')).text()
  assert.doesNotMatch(read, /Add transaction from this email/)
  assert.match(read, /<dt>Reading note<\/dt>\s*<dd>Recorded by hand\.<\/dd>/)

  // Dengan AI: tombolnya ada, yang gagal menghubungi model tidak mengubah email.
  const down = page(store, reader([new TypeError('fetch failed')]).ai)
  assert.match(await (await down.get('/email/2')).text(), /action="\/email\/2\/read"><button class="tombol kedua" type="submit">Read with AI/)
  const failed = await down.post('/email/2/read')
  assert.equal(failed.headers.get('location'), '/email/2?ai=koneksi')
  assert.match(await (await down.get('/email/2?ai=koneksi')).text(), /class="kabar gagal"[\s\S]*The model could not be reached/)
  assert.equal((await store.getEmail(2)).status, 'baru')

  const up = page(store, reader([TRANSACTION]).ai)
  assert.equal((await up.post('/email/2/read')).headers.get('location'), '/email/2')
  assert.equal((await store.getEmail(2)).status, 'terparse')
  assert.equal((await up.post('/email/999/read')).status, 404)
})
