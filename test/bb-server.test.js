// Black box: aplikasi dijalankan seperti oleh pemakai (node dist/node.js) di port acak
// dengan database sementara, lalu diuji hanya lewat HTTP. Tidak ada impor dari kode sumber.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import http from 'node:http'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { tempDir } from './bantuan.js'

const SECRET = 'rahasia-uji-bukan-rahasia-sungguhan'
const dbPath = join(tempDir(), 'uji.db')
let port
let child
let log = ''

async function freePort() {
  const srv = createServer().listen(0, '127.0.0.1')
  await once(srv, 'listening')
  const { port } = srv.address()
  srv.close()
  return port
}

async function start(env = {}) {
  log = ''
  child = spawn('node', ['dist/node.js'], {
    env: { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', DB_PATH: dbPath, WEBHOOK_SECRET: SECRET, ...env },
  })
  child.stdout.on('data', (d) => (log += d))
  child.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 50 && !log.includes('running at'); i++) await new Promise((r) => setTimeout(r, 100))
  assert.match(log, /running at/, `server did not start: ${log}`)
}

async function stop() {
  child.kill('SIGTERM')
  const [code] = await once(child, 'exit')
  return code
}

const url = (path) => `http://127.0.0.1:${port}${path}`
const get = (path) => fetch(url(path))
const post = (body, auth = `Bearer ${SECRET}`) =>
  fetch(url('/webhooks/email'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

// fetch tidak mengizinkan header Host diganti, jadi untuk itu dipakai node:http.
const getWithHost = (host) =>
  new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/inbox', headers: { Host: host } }, (res) => {
      res.resume()
      resolve(res.statusCode)
    }).on('error', reject)
  })

before(async () => {
  port = await freePort()
  await start()
})
after(async () => {
  if (child.exitCode === null) await stop()
})

test('BB-01 the server starts and /sehat answers', async () => {
  const res = await get('/sehat')
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'hidup')
})

test('BB-02 without NODE_ENV, the app runs as production', () => {
  assert.match(log, /Wragad \(production\)/)
})

test('BB-03 a new user sees an empty list', async () => {
  const res = await get('/inbox')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/html/)
  assert.match(await res.text(), /No emails have arrived yet/)
})

test('BB-04 the webhook rejects requests without a secret or with a wrong secret', async () => {
  const body = { messageId: 'bb-1', from: 'bank@contoh.test' }
  assert.equal((await post(body, null)).status, 401)
  assert.equal((await post(body, 'Bearer salah')).status, 401)
  assert.match(await (await get('/inbox')).text(), /No emails have arrived yet/)
})

test('BB-05 a sent email appears in the list and can be opened', async () => {
  const res = await post({
    messageId: 'bb-1',
    from: 'bank@contoh.test',
    subject: '[UJI] Subjek kotak hitam',
    text: 'Label A: nilai A',
    html: '<p>Label A</p>',
  })
  assert.deepEqual(await res.json(), { status: 'baru' })

  const list = await (await get('/inbox')).text()
  assert.match(list, /\[UJI\] Subjek kotak hitam/)
  assert.match(list, /bank@contoh\.test/)
  assert.match(list, / WIB/)
  const href = list.match(/href="(\/email\/\d+)"/)[1]

  const page = await (await get(href)).text()
  assert.match(page, /Label A: nilai A/)
  assert.match(page, /bb-1/)
  assert.match(page, /HTML source/)
})

test('BB-06 sending the same email again adds no row', async () => {
  const res = await post({ messageId: 'bb-1', from: 'bank@contoh.test' })
  assert.deepEqual(await res.json(), { status: 'ganda' })
  const list = await (await get('/inbox')).text()
  assert.equal(list.match(/href="\/email\//g).length, 1)
})

test('BB-07 malformed submissions are rejected with a message', async () => {
  for (const body of ['{rusak', {}, { messageId: 'x' }]) {
    const res = await post(body)
    assert.equal(res.status, 400)
    assert.match((await res.json()).error, /needs JSON/)
  }
})

test('BB-08 submissions over 5 MB are rejected', async () => {
  const res = await post({ messageId: 'bb-besar', from: 'a', subject: 'S'.repeat(6_000_000) })
  assert.equal(res.status, 413)
})

test('BB-09 dangerous content is shown as text', async () => {
  await post({
    messageId: 'bb-xss',
    from: '<img src=x onerror=alert(1)>',
    subject: '<script>alert(1)</script>',
    text: '</pre><script>alert(2)</script>',
  })
  const list = await (await get('/inbox')).text()
  assert.doesNotMatch(list, /<script>alert|<img src=x/)
  const href = [...list.matchAll(/href="(\/email\/\d+)"/g)].map((m) => m[1])
  for (const h of href) {
    assert.doesNotMatch(await (await get(h)).text(), /<script>alert|<img src=x/)
  }
})

test('BB-10 wrong addresses get a 404 with a way back', async () => {
  for (const path of ['/tidak-ada', '/email/99999', '/email/abc', '/.env', '/migrations/0001_email_mentah.sql']) {
    const res = await get(path)
    assert.equal(res.status, 404, path)
    assert.match(await res.text(), /Back to inbox/)
  }
})

test('BB-11 methods other than the provided ones get a 404', async () => {
  const sameSite = { Origin: `http://127.0.0.1:${port}` }
  assert.equal((await fetch(url('/inbox'), { method: 'DELETE', headers: sameSite })).status, 404)
  assert.equal((await fetch(url('/email/1'), { method: 'PUT', headers: sameSite })).status, 404)
  // Tanpa Origin, permintaan yang mengubah data ditolak lebih dulu oleh penjaga formulir.
  assert.equal((await fetch(url('/inbox'), { method: 'DELETE' })).status, 403)
  assert.equal((await get('/webhooks/email')).status, 404)
})

test('BB-12 unknown host names are rejected, default names are accepted', async () => {
  assert.equal(await getWithHost('jahat.example'), 403)
  assert.equal(await getWithHost(`localhost.jahat.example:${port}`), 403)
  assert.equal(await getWithHost(`localhost:${port}`), 200)
  assert.equal(await getWithHost(`127.0.0.1:${port}`), 200)
})

test('BB-13 security headers are sent and CORS is closed', async () => {
  const res = await fetch(url('/inbox'), { headers: { Origin: 'https://jahat.example' } })
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/)
  assert.equal(res.headers.get('x-frame-options'), 'DENY')
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(res.headers.get('access-control-allow-origin'), null)
})

test('BB-14 the secret never appears in the log', () => {
  assert.ok(!log.includes(SECRET))
})

test('BB-15 SIGTERM stops the server cleanly, and data survives a restart', async () => {
  const started = Date.now()
  assert.equal(await stop(), 0)
  assert.ok(Date.now() - started < 3000, 'stops within 3 seconds')

  await start()
  assert.doesNotMatch(log, /migration applied/, 'migrations are not repeated')
  assert.match(await (await get('/inbox')).text(), /\[UJI\] Subjek kotak hitam/)
})

test('BB-16 ALLOWED_HOSTS adds accepted host names', async () => {
  await stop()
  await start({ ALLOWED_HOSTS: 'wragad.test, Lain.Test' })
  assert.equal(await getWithHost('wragad.test'), 200)
  assert.equal(await getWithHost('lain.test'), 200)
  assert.equal(await getWithHost('jahat.example'), 403)
})

test('BB-17 without WEBHOOK_SECRET, the webhook rejects everything and says so in the log', async () => {
  await stop()
  await start({ WEBHOOK_SECRET: '' })
  assert.match(log, /WEBHOOK_SECRET is empty/)
  assert.equal((await post({ messageId: 'bb-2', from: 'a' }, 'Bearer ')).status, 401)
  assert.equal((await post({ messageId: 'bb-2', from: 'a' }, null)).status, 401)
})

test('BB-18 NODE_ENV=development is written to the log', async () => {
  await stop()
  await start({ NODE_ENV: 'development' })
  assert.match(log, /Wragad \(development\)/)
})

test('BB-19 /metrics serves counters and they go up after requests', async () => {
  const count = async () => {
    const res = await get('/metrics')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /^text\/plain/)
    const text = await res.text()
    assert.match(text, /^# TYPE wragad_http_requests_total counter$/m)
    assert.match(text, /^wragad_start_time_seconds \d+$/m)
    return Number(text.match(/status="200"\} (\d+)/)?.[1] ?? 0)
  }
  const before = await count()
  await get('/sehat')
  assert.equal(await count(), before + 1)
})

test('BB-20 /metrics contains no email content', async () => {
  await stop()
  await start()
  await post({ messageId: 'bb-rahasia', from: 'pengirim-uji@contoh.test', subject: 'SUBJEK-UJI-UNIK' })
  const text = await (await get('/metrics')).text()
  assert.match(text, /^wragad_emails_total\{result="baru"\} 1$/m)
  assert.doesNotMatch(text, /SUBJEK-UJI-UNIK|pengirim-uji|bb-rahasia/)
})

// Transaksi lewat formulir. Isinya berlabel [UJI].
const postForm = (path, fields, origin = `http://127.0.0.1:${port}`) =>
  fetch(url(path), {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(origin ? { Origin: origin } : {}) },
    body: new URLSearchParams(fields).toString(),
  })
const trx = (over = {}) => ({
  tanggal: '2026-01-02', jam: '00:30', jumlah: '25.000', arah: 'keluar', merchant: '[UJI] Toko kotak hitam', ...over,
})

test('BB-21 adding a transaction through the form, seeing it in the list and in the overview', async () => {
  const res = await postForm('/transactions', trx())
  assert.equal(res.status, 303)
  const list = await (await get(res.headers.get('location'))).text()
  assert.match(list, /Transaction saved\./)
  assert.match(list, /\[UJI\] Toko kotak hitam/)
  assert.match(list, /Rp25\.000/)
  const month = await (await get('/?month=2026-01')).text()
  assert.match(month, /<dt>Expenses<\/dt><dd>Rp25\.000<\/dd>/)
})

test('BB-22 forms from other sites are rejected and change no data', async () => {
  assert.equal((await postForm('/transactions', trx({ merchant: '[UJI] Dari situs lain' }), 'http://jahat.example')).status, 403)
  assert.equal((await postForm('/transactions', trx({ merchant: '[UJI] Dari situs lain' }), null)).status, 403)
  assert.doesNotMatch(await (await get('/transactions?month=2026-01')).text(), /Dari situs lain/)
})

test('BB-23 transactions survive a server restart, then can be deleted and restored', async () => {
  await stop()
  await start()
  const list = await (await get('/transactions?month=2026-01')).text()
  const id = list.match(/href="\/transactions\/(\d+)"/)[1]
  const gone = await postForm(`/transactions/${id}/delete`, {})
  assert.doesNotMatch(await (await get(gone.headers.get('location'))).text(), /Toko kotak hitam/)
  await postForm(`/transactions/${id}/restore`, {})
  assert.match(await (await get('/transactions?month=2026-01')).text(), /Toko kotak hitam/)
})

test('BB-24 the side menu and the tab bar lead to pages that all exist, and the Notifications buttons point at a dialog that exists (LN-12, LN-21, PN-01)', async () => {
  const home = await (await get('/')).text()
  const links = [...home.matchAll(/<nav class="(?:menu|tab)"[^>]*>.*?<\/nav>/gs)]
    .flatMap((nav) => [...nav[0].matchAll(/href="([^"]+)"/g)])
    .map((m) => m[1])
  assert.deepEqual(links, [
    '/', '/transactions', '/accounts', '/budgets', '/review', '/inbox', '/sources', '/settings',
    '/', '/transactions', '/transactions/new', '/review', '/more',
  ])
  for (const link of new Set(links)) assert.equal((await get(link)).status, 200, link)
  // Notifications is a button, not a link: the bell and the menu item both name the dialog, and the dialog is on the page.
  assert.deepEqual([...home.matchAll(/ commandfor="([^"]+)"/g)].map((m) => m[1]), ['notices', 'notices'])
  assert.match(home, /<dialog id="notices"/)
  assert.equal((await get('/notifications')).status, 200, 'the page behind the panel still exists')
})

test('BB-25 email from a recognized provider is not processed yet, email from other senders is ignored', async () => {
  await post({ messageId: 'bb-dikenal', from: 'Notifikasi <info@mail.seabank.co.id>', subject: '[UJI] dikenal' })
  await post({ messageId: 'bb-asing', from: 'promo@toko.test', subject: '[UJI] asing' })
  const home = await (await get('/inbox')).text()
  const statusOf = (subject) => home.match(new RegExp(`${subject}.*?class="lencana[^"]*">([^<]+)<`, 's'))?.[1]
  assert.equal(statusOf('\\[UJI\\] dikenal'), 'Waiting to be read')
  assert.equal(statusOf('\\[UJI\\] asing'), 'Ignored')
})

test('BB-26 a provider turned off on the Senders screen makes its emails ignored, and that rule persists', async () => {
  const sources = await (await get('/sources')).text()
  const id = sources.match(/href="\/sources\/(\d+)">\s*<span>\s*<span class="subjek">SeaBank/)[1]
  const saved = await postForm(`/sources/${id}`, { nama: 'SeaBank', domain: 'seabank.co.id', kata_terima: '', kata_tolak: '' })
  assert.equal(saved.status, 303)
  await stop()
  await start()
  await post({ messageId: 'bb-mati', from: 'info@seabank.co.id', subject: '[UJI] setelah dimatikan' })
  assert.match(await (await get('/inbox')).text(), /\[UJI\] setelah dimatikan.*?class="lencana[^"]*">Ignored</s)
})

test('BB-27 a category added in Settings appears in the transaction form', async () => {
  assert.doesNotMatch(await (await get('/transactions/new')).text(), /name="kategori"/)
  assert.equal((await postForm('/settings/categories', { nama: '[UJI] Kategori kotak hitam' })).status, 303)
  assert.match(await (await get('/transactions/new')).text(), /<option value="\d+">\[UJI\] Kategori kotak hitam<\/option>/)
  assert.equal((await postForm('/settings/categories', { nama: 'x' }, 'http://jahat.example')).status, 403)
})

test('BB-28 without a Gmail account in the environment there is no pull button and no /sync route', async () => {
  assert.doesNotMatch(await (await get('/inbox')).text(), /action="\/sync"/)
  assert.equal((await postForm('/sync', {})).status, 404)
})

test('BB-29 the old Indonesian page addresses get a 404, not a redirect', async () => {
  for (const path of ['/tinjau', '/transaksi', '/transaksi/baru', '/bulan', '/sumber', '/pengaturan']) {
    const res = await fetch(url(path), { redirect: 'manual' })
    assert.equal(res.status, 404, path)
    assert.equal(res.headers.get('location'), null, path)
  }
})
