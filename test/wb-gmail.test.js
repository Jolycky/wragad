// White box: sambungan Gmail lewat login Google (src/gmail.ts, src/routes-gmail.ts, kartu di Settings).
// Google dan server surat adalah tiruan. Yang diuji: apa yang dikirim ke Google, apa yang disimpan, apa yang
// tampil, dan apa yang tidak boleh tampil atau tercatat. Google yang sungguhan tidak dijangkau di sini.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { createGmail, googleUrls, redirectUriFor } from '../dist/gmail.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { createSync, SyncError } from '../dist/sync.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'
const T0 = new Date('2026-12-18T03:00:00.000Z')
// Alamat di komputer ini yang tidak pernah dihubungi: fetch-nya tiruan. Hanya alamat seperti ini yang diterima googleUrls.
const URLS = googleUrls('http://127.0.0.1:9')
const CLIENT_ID = 'uji-123.apps.googleusercontent.com'
const CLIENT_SECRET = 'rahasia-klien-uji-bukan-sungguhan'
const REFRESH = 'token-segar-uji-bukan-sungguhan'
const CODE = 'kode-uji-bukan-sungguhan'
const ADDRESS = 'uji@contoh.test'

const idToken = (payload) => `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.x`
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
// Nama kolom isian yang meminta fokus saat halaman terbuka.
const focused = (html) =>
  [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]).filter((tag) => /\sautofocus/.test(tag)).map((tag) => tag.match(/name="([^"]+)"/)?.[1])

// Google tiruan: mencatat tiap permintaan, dan jawabannya bisa diganti per uji.
function fakeGoogle() {
  const g = {
    calls: [],
    tokenAnswer: (form) =>
      form.grant_type === 'refresh_token'
        ? json({ access_token: 'akses-uji-bukan-sungguhan', expires_in: 3600 })
        : json({ refresh_token: REFRESH, access_token: 'akses-awal', id_token: idToken({ email: ADDRESS }) }),
    revokeAnswer: () => new Response('', { status: 200 }),
  }
  g.fetch = async (url, init) => {
    const form = Object.fromEntries(new URLSearchParams(String(init.body)))
    g.calls.push({ url, form })
    if (url === URLS.token) return g.tokenAnswer(form)
    if (url === URLS.revoke) return g.revokeAnswer(form)
    throw new Error(`unexpected request to ${url}`)
  }
  return g
}

function setup({ withGmail = true } = {}) {
  const store = sqliteStore(join(tempDir(), 'gmail.db'), './migrations')
  const google = fakeGoogle()
  const clock = { now: T0 }
  const opened = []
  const gmail = createGmail(store, {
    urls: URLS,
    fetch: google.fetch,
    now: () => clock.now,
    openMail: async (config) => {
      opened.push(config)
      return { fake: 'session', config }
    },
  })
  const sync = async () => ({ ok: true, at: T0.toISOString(), added: 0, known: 0, headerOnly: 0, more: false })
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost', '127.0.0.1'], sync, ...(withGmail ? { gmail } : {}) }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, fields = {}, headers = { Origin: ORIGIN }) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(fields).toString(),
    })
  const html = async (path) => (await get(path)).text()
  // Satu putaran masuk sampai Gmail tersambung.
  async function connect() {
    const res = await post('/gmail/connect', { client_id: CLIENT_ID, client_secret: CLIENT_SECRET })
    const state = new URL(res.headers.get('location')).searchParams.get('state')
    return gmail.finish({ code: CODE, state })
  }
  return { store, google, clock, opened, gmail, app, get, post, html, connect }
}

const pendingOf = async (store) => JSON.parse(await store.getSetting('gmail_masuk_tertunda'))
const quiet = (t) => t.mock.method(console, 'error', () => {})

test('WB-273 the Gmail card: absent where the app has no Gmail sign-in, three states, and the secret is never shown again (GC-02 to GC-05)', async () => {
  const none = setup({ withGmail: false })
  const without = await none.html('/settings')
  assert.doesNotMatch(without, /id="gmail"/)
  // Catatan di bawah halaman menyebut sambungan Gmail sebagai pengecualian hanya kalau kartunya ada (SP-12).
  assert.match(without, /are not stored in the database and cannot be changed from the web pages/)
  assert.doesNotMatch(without, /Gmail sign-in above/)
  assert.equal((await none.post('/gmail/connect', { client_id: 'x', client_secret: 'y' })).status, 404)
  assert.equal((await none.get('/gmail/callback?state=x')).status, 404)
  assert.equal((await none.post('/gmail/disconnect')).status, 404)

  // Belum tersambung: dua kolom dan satu tombol. Kolom rahasia berjenis password.
  const s = setup()
  let html = await s.html('/settings')
  assert.match(html, /<section class="kartu" id="gmail">/)
  assert.match(html, /<input type="text"[^>]*name="client_id"/)
  assert.match(html, /<input type="password"[^>]*name="client_secret"/)
  assert.match(html, /Stored in the database and never shown again\./)
  assert.match(html, /Connect Gmail\s*<\/button>/)
  assert.match(html, /The Gmail sign-in above is the exception: it is kept in the database, so it survives a restart\./)
  // Peramban membawa fragment di action lewat pengalihan ke Google (terlihat di Chrome), jadi action tidak boleh memuatnya.
  assert.match(html, /<form class="isian" method="post" action="\/gmail\/connect">/)
  assert.doesNotMatch(html, /Not connected\./, 'no error summary before anything was submitted')
  assert.deepEqual(focused(html), [], 'nothing grabs focus before anything was submitted')
  assert.doesNotMatch(html, /Disconnect Gmail/)

  // Kolom kosong: dua pesan, tak ada yang tersimpan, tak ada sambungan ke Google.
  let res = await s.post('/gmail/connect', { client_id: '', client_secret: '' })
  assert.equal(res.status, 400)
  html = await res.text()
  assert.match(html, /Fix this: Fill in the client ID\./)
  assert.match(html, /Fix this: Fill in the client secret\./)
  assert.match(html, /aria-invalid="true"/)
  // Ringkasan di atas formulir, supaya pembaca layar langsung diberi tahu, dengan jumlah yang benar.
  assert.match(html, /<p class="salah" role="alert">\s*Not connected\. 2 fields need fixing\./)
  // Fokus ke kolom pertama yang salah: peramban menggulir ke sana, bukan berhenti di puncak halaman Settings yang panjang.
  assert.deepEqual(focused(html), ['client_id'])
  // Yang sudah diketik tetap ada. Terlalu panjang ditolak, di kedua kolom.
  res = await s.post('/gmail/connect', { client_id: 'ketikan-saya', client_secret: '' })
  assert.equal(res.status, 400)
  html = await res.text()
  assert.match(html, /value="ketikan-saya"/)
  assert.doesNotMatch(html, /Fill in the client ID/)
  assert.match(html, /Not connected\. 1 field needs fixing\./)
  assert.deepEqual(focused(html), ['client_secret'], 'only the secret is wrong, so only it takes focus')
  res = await s.post('/gmail/connect', { client_id: 'a'.repeat(201), client_secret: 'b'.repeat(201) })
  assert.equal(res.status, 400)
  html = await res.text()
  assert.equal(html.match(/Use at most 200 characters\./g).length, 2)
  assert.deepEqual(focused(html), ['client_id'], 'two wrong fields, one focus')
  assert.deepEqual(await s.gmail.status(), { clientId: '', hasSecret: false, address: null })
  assert.deepEqual(s.google.calls, [])

  // Sesudah klien tersimpan, rahasianya tidak tampil lagi, dan kolom kosong berarti "pakai yang tersimpan".
  assert.equal((await s.post('/gmail/connect', { client_id: CLIENT_ID, client_secret: CLIENT_SECRET })).status, 303)
  html = await s.html('/settings')
  assert.match(html, /Saved\. Leave empty to keep it\./)
  assert.ok(!html.includes(CLIENT_SECRET), 'the secret is not in the page')
  assert.match(html, new RegExp(`value="${CLIENT_ID}"`))
  assert.equal((await s.post('/gmail/connect', { client_id: CLIENT_ID, client_secret: '' })).status, 303)
  assert.equal((await s.gmail.status()).hasSecret, true)

  // Tersambung: alamat dan tombol putus. Tidak ada kolom lagi. Alamat di-escape.
  assert.equal(await s.connect(), 'ok')
  html = await s.html('/settings')
  assert.match(html, /Connected as <strong>uji@contoh\.test<\/strong>/)
  assert.match(html, /Disconnect Gmail/)
  assert.doesNotMatch(html, /name="client_secret"/)
  assert.ok(![CLIENT_SECRET, REFRESH, CODE].some((secret) => html.includes(secret)))
  // Alamat tanpa token (penyimpanan yang berhenti di tengah) belum berarti tersambung, dan sebaliknya.
  await s.store.setSetting('gmail_token_segar', '')
  assert.equal((await s.gmail.status()).address, null)
  assert.doesNotMatch(await s.html('/settings'), /Connected as/)
  await s.store.setSetting('gmail_token_segar', REFRESH)
  await s.store.setSetting('gmail_alamat', '')
  assert.equal((await s.gmail.status()).address, null)
  await s.store.setSetting('gmail_alamat', ADDRESS)
  assert.equal((await s.gmail.status()).address, ADDRESS)
  await s.store.setSetting('gmail_alamat', '<script>x</script>@contoh.test')
  html = await s.html('/settings')
  assert.doesNotMatch(html, /<script>x/)
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;@contoh\.test/)
})

test('WB-274 Connect Gmail sends the browser to Google with a one-time state, a PKCE challenge, and a loopback return address (GC-10, GC-11)', async () => {
  const s = setup()
  const res = await s.post('/gmail/connect', { client_id: CLIENT_ID, client_secret: CLIENT_SECRET })
  assert.equal(res.status, 303)
  const url = new URL(res.headers.get('location'))
  assert.equal(`${url.origin}${url.pathname}`, URLS.auth)
  const q = Object.fromEntries(url.searchParams)
  assert.deepEqual(
    [q.response_type, q.client_id, q.redirect_uri, q.scope, q.access_type, q.prompt, q.code_challenge_method],
    ['code', CLIENT_ID, 'http://127.0.0.1/gmail/callback', 'https://mail.google.com/ openid email', 'offline', 'consent', 'S256'],
  )
  assert.ok(!url.search.includes(CLIENT_SECRET), 'the secret never travels through the browser')
  const pending = await pendingOf(s.store)
  assert.equal(pending.state, q.state)
  assert.equal(q.code_challenge, createHash('sha256').update(pending.verifier).digest('base64url'), 'the challenge is the hash of the saved verifier')
  assert.ok(q.state.length >= 30 && pending.verifier.length >= 43, 'long enough to be unguessable')
  assert.equal(pending.at, T0.toISOString())

  const again = await s.post('/gmail/connect', { client_id: CLIENT_ID, client_secret: '' })
  assert.notEqual(new URL(again.headers.get('location')).searchParams.get('state'), q.state, 'a new state each time')

  // Tiga alamat Google yang sungguhan. Semua uji lain memakai Google tiruan, jadi salah ketik di sini hanya ketahuan di sini.
  assert.deepEqual(googleUrls(undefined), {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    revoke: 'https://oauth2.googleapis.com/revoke',
  })
  // GOOGLE_BASE_URL hanya untuk uji, dan hanya yang menunjuk komputer ini diterima, supaya nilai yang salah tidak
  // mengirim rahasia klien dan token ke server lain (GC-43). Yang dicek nama host hasil urai, bukan potongan teks.
  for (const base of ['http://127.0.0.1:8899', 'http://localhost:8899', 'http://[::1]:8899']) {
    assert.deepEqual(googleUrls(base), { auth: `${base}/auth`, token: `${base}/token`, revoke: `${base}/revoke` })
  }
  assert.equal(googleUrls('').token, 'https://oauth2.googleapis.com/token', 'empty means not set')
  for (const base of [
    'https://oauth2.googleapis.com',
    'http://google.test',
    'http://127.0.0.1.contoh.test',
    'http://localhost.contoh.test',
    'http://127.0.0.1@contoh.test',
    'http://contoh.test/?127.0.0.1',
    'bukan-alamat',
  ]) {
    assert.throws(() => googleUrls(base), /GOOGLE_BASE_URL is only for tests and must point to this computer/, base)
  }
  assert.equal(redirectUriFor('http://localhost:8787/settings'), 'http://127.0.0.1:8787/gmail/callback')
  assert.equal(redirectUriFor('http://127.0.0.1:9000/x?y=1'), 'http://127.0.0.1:9000/gmail/callback')
  assert.equal(redirectUriFor('http://[::1]:8787/'), 'http://[::1]:8787/gmail/callback')
  assert.equal(redirectUriFor('https://wragad.test/'), 'https://wragad.test/gmail/callback')
  assert.deepEqual(s.google.calls, [], 'nothing is sent to Google by the server at this point')
})

test('WB-275 the return from Google is accepted once, only with the right state, in time, and only if the owner said yes (GC-12, GC-13, GC-42)', async (t) => {
  quiet(t)
  const s = setup()
  const begin = async () => {
    const res = await s.post('/gmail/connect', { client_id: CLIENT_ID, client_secret: CLIENT_SECRET })
    return new URL(res.headers.get('location')).searchParams.get('state')
  }
  assert.equal(await s.gmail.finish({ code: CODE, state: 'tidak-ada-yang-menunggu' }), 'mismatch')

  let state = await begin()
  assert.equal(await s.gmail.finish({ code: CODE, state: 'salah' }), 'mismatch')
  assert.equal(await s.gmail.finish({ code: CODE }), 'mismatch', 'no state at all')
  assert.equal(await s.gmail.finish({ code: CODE, state: `${state}x` }), 'mismatch', 'a longer state')
  assert.equal(await s.gmail.finish({ code: CODE, state: state.slice(0, -1) }), 'mismatch', 'a shorter state')
  assert.deepEqual(s.google.calls, [], 'a wrong state never reaches Google')
  assert.equal((await s.gmail.status()).address, null)

  // Penolakan: tak ada yang tersimpan, dan state-nya habis dipakai.
  assert.equal(await s.gmail.finish({ error: 'access_denied', state }), 'denied')
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'mismatch', 'the state was used up by the refusal')

  // Pas 10 menit masih sah, lewat sedikit tidak.
  state = await begin()
  s.clock.now = new Date(T0.getTime() + 10 * 60_000)
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'ok')
  s.clock.now = T0
  await s.gmail.disconnect()
  state = await begin()
  s.clock.now = new Date(T0.getTime() + 10 * 60_000 + 1)
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'mismatch', 'one millisecond too late')

  // Dipakai ulang: yang kedua ditolak.
  s.clock.now = T0
  state = await begin()
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'ok')
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'mismatch', 'replay')

  // Dua permintaan kembali yang sama persis pada saat yang sama: keduanya membaca catatan sebelum salah satunya
  // menghapusnya, tetapi hanya satu yang boleh menukar kode ke Google.
  state = await begin()
  s.google.calls.length = 0
  assert.deepEqual(await Promise.all([s.gmail.finish({ code: CODE, state }), s.gmail.finish({ code: CODE, state })]), ['ok', 'mismatch'])
  assert.equal(s.google.calls.length, 1, 'one exchange with Google, not two')

  // Tanpa kode, atau catatan rusak.
  state = await begin()
  assert.equal(await s.gmail.finish({ state }), 'failed')
  await s.store.setSetting('gmail_masuk_tertunda', '{rusak')
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'mismatch')

  // Lewat rute: tiap hasil punya pesan di kartu, dan yang gagal berwarna aksen.
  state = await begin()
  let res = await s.get('/gmail/callback?code=x&state=salah')
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/settings?gmail=mismatch#gmail')
  let html = await s.html('/settings?gmail=mismatch')
  assert.match(html, /<div class="kabar gagal" role="status">\s*<p>The Google sign-in did not match or has expired\./)
  res = await s.get(`/gmail/callback?error=access_denied&state=${state}`)
  assert.equal(res.headers.get('location'), '/settings?gmail=denied#gmail')
  assert.match(await s.html('/settings?gmail=denied'), /Google did not give access, so Gmail is not connected/)
  state = await begin()
  res = await s.get(`/gmail/callback?code=${CODE}&state=${state}`)
  assert.equal(res.headers.get('location'), '/settings?gmail=connected#gmail')
  html = await s.html('/settings?gmail=connected')
  assert.match(html, /<div class="kabar" role="status">\s*<p>Gmail is connected\./)
  assert.doesNotMatch(await s.html('/settings?gmail=niet'), /kabar gagal/, 'an unknown message code shows nothing')
  // Nama yang dimiliki semua objek JavaScript bukan kode pesan: tidak ada kotak kabar, juga bukan yang kosong.
  for (const key of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.doesNotMatch(await s.html(`/settings?gmail=${key}`), /class="kabar/, key)
  }
})

test('WB-276 the code is exchanged on the server, and only the address and refresh token are saved, never shown or logged (GC-14 to GC-16, GC-24)', async (t) => {
  const logged = quiet(t)
  const s = setup()
  assert.equal(await s.connect(), 'ok')
  const [exchange] = s.google.calls
  assert.equal(exchange.url, URLS.token)
  assert.equal(exchange.form.grant_type, 'authorization_code')
  assert.equal(exchange.form.code, CODE)
  assert.equal(exchange.form.client_id, CLIENT_ID)
  assert.equal(exchange.form.client_secret, CLIENT_SECRET)
  assert.equal(exchange.form.redirect_uri, 'http://127.0.0.1/gmail/callback')
  assert.match(exchange.form.code_verifier, /^[A-Za-z0-9_-]{43,}$/)
  assert.deepEqual(await s.gmail.status(), { clientId: CLIENT_ID, hasSecret: true, address: ADDRESS })
  assert.equal(await s.store.getSetting('gmail_token_segar'), REFRESH)
  assert.equal(await s.store.getSetting('gmail_masuk_tertunda'), '', 'the one-time state is gone')

  // Jawaban yang kurang: tak ada yang tersimpan, dan pesan log hanya menyebut apa yang kurang.
  const bad = async (answer) => {
    const x = setup()
    x.google.tokenAnswer = answer
    assert.equal(await x.connect(), 'failed')
    assert.equal((await x.gmail.status()).address, null)
    assert.equal(await x.store.getSetting('gmail_token_segar'), null)
    return x
  }
  await bad(() => json({ access_token: 'a', id_token: idToken({ email: ADDRESS }) }))
  assert.match(String(logged.mock.calls.at(-1).arguments[0]), /sent no refresh token/)
  await bad(() => json({ refresh_token: REFRESH }))
  assert.match(String(logged.mock.calls.at(-1).arguments[0]), /sent no email address/)
  await bad(() => json({ refresh_token: REFRESH, id_token: 'bukan-jwt' }))
  await bad(() => json({ refresh_token: REFRESH, id_token: idToken({ email: 'tanpa-at' }) }))
  await bad(() => json({ refresh_token: REFRESH, id_token: idToken({ email: 42 }) }))
  // Isi id_token yang bukan objek: JSON null dan sebuah teks.
  await bad(() => json({ refresh_token: REFRESH, id_token: idToken(null) }))
  await bad(() => json({ refresh_token: REFRESH, id_token: idToken(ADDRESS) }))
  await bad(() => json({ refresh_token: '', id_token: idToken({ email: ADDRESS }) }))
  await bad(() => json({ error: 'invalid_grant', error_description: `Bad ${CODE} ${REFRESH}` }, 400))
  assert.match(String(logged.mock.calls.at(-1).arguments[0]), /Google answered invalid_grant$/)
  await bad(() => new Response('<html>bukan json</html>', { status: 502 }))
  assert.match(String(logged.mock.calls.at(-1).arguments[0]), /Google answered unknown$/)
  const offline = setup()
  offline.google.fetch = async () => {
    throw new Error('ECONNREFUSED')
  }
  const gmail = createGmail(offline.store, { urls: URLS, fetch: offline.google.fetch, now: () => T0 })
  await offline.post('/gmail/connect', { client_id: CLIENT_ID, client_secret: CLIENT_SECRET })
  const state = (await pendingOf(offline.store)).state
  assert.equal(await gmail.finish({ code: CODE, state }), 'failed')
  assert.match(String(logged.mock.calls.at(-1).arguments[0]), /Google answered network$/)

  // Sambung ulang yang berhenti di tengah menyimpan: alamat dan token yang tersimpan tetap satu pasangan. Alamat
  // baru yang lebih dulu ditulis, atau alamat lama yang dibiarkan, akan meninggalkan alamat satu akun dengan
  // token akun lain, dan penarikan berikutnya membaca kotak surat yang salah.
  const NEW_ADDRESS = 'baru@contoh.test'
  const NEW_REFRESH = 'token-baru-uji-bukan-sungguhan'
  for (const failingKey of ['gmail_token_segar', 'gmail_alamat']) {
    const x = setup()
    assert.equal(await x.connect(), 'ok')
    x.google.tokenAnswer = () => json({ refresh_token: NEW_REFRESH, id_token: idToken({ email: NEW_ADDRESS }) })
    const stopping = Object.create(x.store)
    stopping.setSetting = async (key, value) => {
      if (key === failingKey && (value === NEW_REFRESH || value === NEW_ADDRESS)) throw new Error('the disk is full')
      return x.store.setSetting(key, value)
    }
    const flaky = createGmail(stopping, { urls: URLS, fetch: x.google.fetch, now: () => T0 })
    await x.post('/gmail/connect', { client_id: CLIENT_ID })
    const pending = (await pendingOf(x.store)).state
    await assert.rejects(flaky.finish({ code: CODE, state: pending }), /the disk is full/)
    const { address } = await flaky.status()
    const token = await x.store.getSetting('gmail_token_segar')
    const together = (address === ADDRESS && token === REFRESH) || (address === NEW_ADDRESS && token === NEW_REFRESH)
    assert.ok(address === null || together, `stopping at ${failingKey} must not pair ${address} with the token ${token}`)
  }

  const everything = logged.mock.calls.map((c) => c.arguments.join(' ')).join('\n')
  for (const secret of [CODE, REFRESH, CLIENT_SECRET]) assert.ok(!everything.includes(secret), 'no secret in the log')
})

test('WB-277 every pull asks Google for a fresh access token, and tells a refused connection from an unreachable Google (GC-20 to GC-24)', async (t) => {
  const logged = quiet(t)
  const s = setup()
  await assert.rejects(s.gmail.open(), (err) => !(err instanceof SyncError) && err.message === 'Gmail is not connected')
  await s.connect()
  s.google.calls.length = 0

  const first = await s.gmail.open()
  assert.deepEqual(s.opened[0], { host: 'imap.gmail.com', port: 993, user: ADDRESS, accessToken: 'akses-uji-bukan-sungguhan' })
  assert.equal(first.fake, 'session')
  assert.deepEqual(s.google.calls[0].form, {
    grant_type: 'refresh_token',
    refresh_token: REFRESH,
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
  })
  await s.gmail.open()
  assert.equal(s.google.calls.length, 2, 'nothing is kept between pulls')
  // Tiap tarikan memakai access token yang baru saja diberikan Google, bukan yang dipakai tarikan sebelumnya.
  let n = 0
  s.google.tokenAnswer = () => json({ access_token: `akses-${++n}` })
  await s.gmail.open()
  await s.gmail.open()
  assert.deepEqual(
    s.opened.slice(-2).map((config) => config.accessToken),
    ['akses-1', 'akses-2'],
  )

  const reasonOf = async (answer) => {
    s.google.tokenAnswer = answer
    const err = await s.gmail.open().then(
      () => null,
      (e) => e,
    )
    assert.ok(err instanceof SyncError, String(err))
    return [err.reason, err.message]
  }
  assert.deepEqual(await reasonOf(() => json({ error: 'invalid_grant' }, 400)), ['login', 'Google answered invalid_grant'])
  assert.deepEqual(await reasonOf(() => json({ error: 'invalid_client' }, 401)), ['login', 'Google answered invalid_client'])
  assert.deepEqual(await reasonOf(() => json({ error: 'unauthorized_client' }, 400)), ['login', 'Google answered unauthorized_client'])
  assert.deepEqual(await reasonOf(() => json({ access_token: '' })), ['login', 'Google sent no access token'])
  assert.deepEqual(await reasonOf(() => json({ error: 'backend_error' }, 500)), ['koneksi', 'Google answered backend_error'])
  assert.deepEqual(await reasonOf(() => json({ error: 'backend_error' }, 503)), ['koneksi', 'Google answered backend_error'])
  assert.deepEqual(await reasonOf(() => json({ error: 'rate_limit_exceeded' }, 429)), ['koneksi', 'Google answered rate_limit_exceeded'])
  // Jawaban yang isinya bukan kode galat tidak ikut terbawa.
  assert.deepEqual(await reasonOf(() => json({ error: `Token ${REFRESH} habis` }, 400)), ['login', 'Google answered unknown'])
  // Jawaban sukses yang tidak terbaca (isinya bukan JSON, atau sambungan putus di tengah) masalah jaringan, bukan salah pemakai.
  // Jawaban galat yang bukan JSON tetap dinilai dari kode statusnya.
  assert.deepEqual(await reasonOf(() => new Response('<html>portal</html>', { status: 200 })), ['koneksi', 'Google answered network'])
  const cutOff = new ReadableStream({ start: (controller) => controller.error(new TypeError('terminated')) })
  assert.deepEqual(await reasonOf(() => new Response(cutOff, { status: 200 })), ['koneksi', 'Google answered network'])
  assert.deepEqual(await reasonOf(() => new Response('<html>salah</html>', { status: 400 })), ['login', 'Google answered unknown'])
  assert.deepEqual(await reasonOf(() => new Response('<html>macet</html>', { status: 502 })), ['koneksi', 'Google answered unknown'])
  s.google.fetch = async () => {
    throw new Error(`ECONNRESET ${REFRESH}`)
  }
  const dropped = createGmail(s.store, { urls: URLS, fetch: s.google.fetch, now: () => T0 })
  const err = await dropped.open().catch((e) => e)
  assert.deepEqual([err.reason, err.message], ['koneksi', 'Google answered network'])

  // Google yang tidak pernah menjawab: tiap permintaan dibatasi 15 detik, dan yang kehabisan waktu dihitung tak terjangkau.
  // Batas waktunya diganti signal yang sudah berhenti, supaya uji tidak menunggu 15 detik sungguhan.
  const waits = []
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    waits.push(ms)
    return AbortSignal.abort()
  })
  const silent = createGmail(s.store, {
    urls: URLS,
    now: () => T0,
    fetch: async (_url, init) => {
      if (init.signal.aborted) throw new DOMException('The operation timed out.', 'TimeoutError')
      return json({ access_token: 'tidak-sampai' })
    },
  })
  const late = await silent.open().catch((e) => e)
  assert.deepEqual([late.reason, late.message], ['koneksi', 'Google answered network'])
  assert.deepEqual(waits, [15_000])

  // Lewat penarik: hasil yang tersimpan hanya jenisnya, dan log tidak memuat jawaban Google.
  s.google.tokenAnswer = () => json({ error: 'invalid_grant', error_description: `Bad ${REFRESH}` }, 400)
  const sync = createSync(s.store, s.gmail.open, { sinceDays: 30, now: () => T0 })
  assert.deepEqual(await sync(), { ok: false, at: T0.toISOString(), reason: 'login' })
  const everything = logged.mock.calls.map((c) => c.arguments.join(' ')).join('\n')
  assert.match(everything, /Email pull failed \(login\): Google answered invalid_grant/)
  assert.ok(!everything.includes(REFRESH))
})

test('WB-278 a connection that Google refuses is shown on Settings and on the Inbox, with a button to connect again (GC-03, GC-21, GC-18)', async (t) => {
  quiet(t)
  const s = setup()
  const failed = (reason) => s.store.setSetting('sinkron_terakhir', JSON.stringify({ ok: false, at: T0.toISOString(), reason }))

  // Belum tersambung: Inbox menawarkan Connect Gmail dan tidak ada tombol tarik.
  let html = await s.html('/inbox')
  assert.doesNotMatch(html, /action="\/sync"/)
  assert.match(html, /<a class="tombol" href="\/settings#gmail">\s*Connect Gmail\s*<\/a>/)
  assert.match(html, /Connect it on the Settings page/)

  await s.connect()
  await failed('login')
  html = await s.html('/settings')
  assert.match(html, /<div class="kabar gagal" role="status">\s*<p>\s*Google no longer accepts this connection\./)
  assert.match(html, /<input type="hidden" name="client_id" value="uji-123\.apps\.googleusercontent\.com"\/?>/)
  assert.match(html, /Connect Gmail again/)
  assert.match(html, /<form method="post" action="\/gmail\/connect">/)
  assert.ok(!html.includes(CLIENT_SECRET))
  html = await s.html('/inbox')
  assert.match(html, /action="\/sync"/)
  assert.match(html, /Google no longer accepts the Gmail connection\. Connect Gmail again on the <a href="\/settings#gmail">Settings<\/a> page\./)

  // Connect again: the saved secret is reused, and the old failure is not what the owner is asked about.
  const res = await s.post('/gmail/connect', { client_id: CLIENT_ID })
  assert.equal(res.status, 303)
  assert.match(res.headers.get('location'), /^http:\/\/127\.0\.0\.1:9\/auth\?/)
  // Masuk yang ditolak atau gagal tidak mengubah apa-apa: token yang tersimpan masih yang ditolak, jadi peringatannya tetap.
  let state = new URL(res.headers.get('location')).searchParams.get('state')
  assert.equal(await s.gmail.finish({ error: 'access_denied', state }), 'denied')
  assert.match(await s.html('/settings'), /Connect Gmail again/)
  const goodAnswer = s.google.tokenAnswer
  const again = await s.post('/gmail/connect', { client_id: CLIENT_ID })
  state = new URL(again.headers.get('location')).searchParams.get('state')
  s.google.tokenAnswer = () => json({ error: 'invalid_grant' }, 400)
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'failed')
  assert.match(await s.html('/settings'), /Connect Gmail again/)
  // Sesudah masuk berhasil, penolakan yang lama dilupakan: Settings dan Inbox menceritakan sambungan yang baru.
  s.google.tokenAnswer = goodAnswer
  const last = await s.post('/gmail/connect', { client_id: CLIENT_ID })
  state = new URL(last.headers.get('location')).searchParams.get('state')
  assert.equal(await s.gmail.finish({ code: CODE, state }), 'ok')
  html = await s.html('/settings')
  assert.match(html, /Connected as <strong>uji@contoh\.test<\/strong>/)
  assert.doesNotMatch(html, /Connect Gmail again|no longer accepts/)
  html = await s.html('/inbox')
  assert.match(html, /No emails have been pulled from Gmail yet\./)
  assert.doesNotMatch(html, /no longer accepts/)

  // Other failures, and a good pull, do not say "connect again".
  for (const reason of ['koneksi', 'lain', 'tanpa-penyedia']) {
    await failed(reason)
    assert.doesNotMatch(await s.html('/settings'), /Connect Gmail again/, reason)
  }
  await s.store.setSetting('sinkron_terakhir', JSON.stringify({ ok: true, at: T0.toISOString(), added: 1, known: 0, headerOnly: 0, more: false }))
  assert.doesNotMatch(await s.html('/settings'), /Connect Gmail again/)
  // Disconnected: an old login failure is not shown on the form.
  await failed('login')
  await s.gmail.disconnect()
  assert.doesNotMatch(await s.html('/settings'), /Connect Gmail again|no longer accepts/)
})

test('WB-279 Disconnect revokes the token at Google, then removes the address and token but keeps the client (GC-30, GC-31)', async () => {
  const s = setup()
  await s.connect()
  s.google.calls.length = 0

  let res = await s.post('/gmail/disconnect')
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), '/settings?gmail=disconnected#gmail')
  assert.deepEqual(s.google.calls, [{ url: URLS.revoke, form: { token: REFRESH } }])
  assert.deepEqual(await s.gmail.status(), { clientId: CLIENT_ID, hasSecret: true, address: null })
  assert.equal(await s.store.getSetting('gmail_token_segar'), '')
  assert.equal(await s.store.getSetting('gmail_alamat'), '')
  assert.doesNotMatch(await s.html('/inbox'), /action="\/sync"/)
  assert.equal((await s.post('/sync')).status, 404)
  const html = await s.html('/settings?gmail=disconnected')
  assert.match(html, /Gmail is disconnected\. The saved sign-in was removed\./)
  assert.match(html, /Saved\. Leave empty to keep it\./)

  // Tidak ada yang disambung: tidak ada yang dicabut, dan tidak ada galat.
  s.google.calls.length = 0
  res = await s.post('/gmail/disconnect')
  assert.equal(res.headers.get('location'), '/settings?gmail=disconnected#gmail', 'nothing was left at Google to revoke')
  assert.deepEqual(s.google.calls, [])

  // Google tidak terjangkau atau menolak: data lokal tetap hilang, dan halaman bilang untuk mencabut sendiri.
  for (const broken of [
    () => {
      throw new Error('ECONNREFUSED')
    },
    () => new Response('', { status: 400 }),
  ]) {
    await s.connect()
    s.google.revokeAnswer = broken
    res = await s.post('/gmail/disconnect')
    assert.equal(res.headers.get('location'), '/settings?gmail=unrevoked#gmail')
    assert.equal((await s.gmail.status()).address, null, 'removed locally anyway')
    assert.equal(await s.store.getSetting('gmail_token_segar'), '')
    assert.match(await s.html('/settings?gmail=unrevoked'), /Google did not confirm the cancellation\. Also remove Wragad at myaccount\.google\.com\/permissions\./)
  }
})

test('WB-280 the three forms are guarded like the others, and the page policy lets a form end at Google and nowhere else (GC-40, GC-41)', async () => {
  const s = setup()
  const fields = { client_id: CLIENT_ID, client_secret: CLIENT_SECRET }
  assert.equal((await s.post('/gmail/connect', fields, { Origin: 'http://jahat.example' })).status, 403)
  assert.equal((await s.post('/gmail/connect', fields, {})).status, 403, 'no Origin at all')
  assert.equal((await s.post('/gmail/disconnect', {}, { Origin: 'http://jahat.example' })).status, 403)
  assert.equal((await s.post('/gmail/disconnect', {}, {})).status, 403)
  assert.equal(await s.store.getSetting('gmail_client_id'), null, 'a refused form saves nothing')

  const huge = { client_id: 'a'.repeat(30_000), client_secret: 'b' }
  assert.equal((await s.post('/gmail/connect', huge)).status, 413)
  assert.equal((await s.post('/gmail/disconnect', huge)).status, 413)
  assert.equal(await s.store.getSetting('gmail_client_id'), null)

  const csp = (await s.get('/settings')).headers.get('content-security-policy')
  assert.match(csp, /form-action 'self' https:\/\/accounts\.google\.com(;|$)/)
  assert.doesNotMatch(csp, /form-action[^;]*(googleapis|\*)/)

  // Nama host asing ditolak seperti di halaman lain.
  const res = await s.app.request('http://jahat.example/gmail/callback?state=x')
  assert.equal(res.status, 403)
})
