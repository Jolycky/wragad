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
  for (let i = 0; i < 50 && !log.includes('jalan di'); i++) await new Promise((r) => setTimeout(r, 100))
  assert.match(log, /jalan di/, `server tidak menyala: ${log}`)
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
    http.get({ host: '127.0.0.1', port, path: '/', headers: { Host: host } }, (res) => {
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

test('BB-01 server menyala dan /sehat menjawab', async () => {
  const res = await get('/sehat')
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'hidup')
})

test('BB-02 tanpa NODE_ENV, aplikasi jalan sebagai production', () => {
  assert.match(log, /Wragad \(production\)/)
})

test('BB-03 pemakai baru melihat daftar kosong', async () => {
  const res = await get('/')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/html/)
  assert.match(await res.text(), /Belum ada email/)
})

test('BB-04 webhook menolak tanpa secret dan dengan secret salah', async () => {
  const body = { messageId: 'bb-1', from: 'bank@contoh.test' }
  assert.equal((await post(body, null)).status, 401)
  assert.equal((await post(body, 'Bearer salah')).status, 401)
  assert.match(await (await get('/')).text(), /Belum ada email/)
})

test('BB-05 email yang dikirim muncul di daftar dan bisa dibuka', async () => {
  const res = await post({
    messageId: 'bb-1',
    from: 'bank@contoh.test',
    subject: '[UJI] Subjek kotak hitam',
    text: 'Label A: nilai A',
    html: '<p>Label A</p>',
  })
  assert.deepEqual(await res.json(), { status: 'baru' })

  const list = await (await get('/')).text()
  assert.match(list, /\[UJI\] Subjek kotak hitam/)
  assert.match(list, /bank@contoh\.test/)
  assert.match(list, / WIB/)
  const href = list.match(/href="(\/email\/\d+)"/)[1]

  const page = await (await get(href)).text()
  assert.match(page, /Label A: nilai A/)
  assert.match(page, /bb-1/)
  assert.match(page, /Sumber HTML/)
})

test('BB-06 email yang sama dikirim lagi tidak menambah baris', async () => {
  const res = await post({ messageId: 'bb-1', from: 'bank@contoh.test' })
  assert.deepEqual(await res.json(), { status: 'ganda' })
  const list = await (await get('/')).text()
  assert.equal(list.match(/href="\/email\//g).length, 1)
})

test('BB-07 kiriman yang salah bentuk ditolak dengan pesan', async () => {
  for (const body of ['{rusak', {}, { messageId: 'x' }]) {
    const res = await post(body)
    assert.equal(res.status, 400)
    assert.match((await res.json()).error, /butuh JSON/)
  }
})

test('BB-08 kiriman di atas 5 MB ditolak', async () => {
  const res = await post({ messageId: 'bb-besar', from: 'a', subject: 'S'.repeat(6_000_000) })
  assert.equal(res.status, 413)
})

test('BB-09 isi berbahaya tampil sebagai huruf', async () => {
  await post({
    messageId: 'bb-xss',
    from: '<img src=x onerror=alert(1)>',
    subject: '<script>alert(1)</script>',
    text: '</pre><script>alert(2)</script>',
  })
  const list = await (await get('/')).text()
  assert.doesNotMatch(list, /<script>alert|<img src=x/)
  const href = [...list.matchAll(/href="(\/email\/\d+)"/g)].map((m) => m[1])
  for (const h of href) {
    assert.doesNotMatch(await (await get(h)).text(), /<script>alert|<img src=x/)
  }
})

test('BB-10 alamat yang salah dijawab 404 dengan jalan pulang', async () => {
  for (const path of ['/tidak-ada', '/email/99999', '/email/abc', '/.env', '/migrations/0001_email_mentah.sql']) {
    const res = await get(path)
    assert.equal(res.status, 404, path)
    assert.match(await res.text(), /Kembali ke daftar email/)
  }
})

test('BB-11 metode selain yang disediakan dijawab 404', async () => {
  const sameSite = { Origin: `http://127.0.0.1:${port}` }
  assert.equal((await fetch(url('/'), { method: 'DELETE', headers: sameSite })).status, 404)
  assert.equal((await fetch(url('/email/1'), { method: 'PUT', headers: sameSite })).status, 404)
  // Tanpa Origin, permintaan yang mengubah data ditolak lebih dulu oleh penjaga formulir.
  assert.equal((await fetch(url('/'), { method: 'DELETE' })).status, 403)
  assert.equal((await get('/webhooks/email')).status, 404)
})

test('BB-12 nama host asing ditolak, nama bawaan diterima', async () => {
  assert.equal(await getWithHost('jahat.example'), 403)
  assert.equal(await getWithHost(`localhost.jahat.example:${port}`), 403)
  assert.equal(await getWithHost(`localhost:${port}`), 200)
  assert.equal(await getWithHost(`127.0.0.1:${port}`), 200)
})

test('BB-13 header keamanan terkirim dan CORS tertutup', async () => {
  const res = await fetch(url('/'), { headers: { Origin: 'https://jahat.example' } })
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/)
  assert.equal(res.headers.get('x-frame-options'), 'DENY')
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(res.headers.get('access-control-allow-origin'), null)
})

test('BB-14 secret tidak pernah muncul di log', () => {
  assert.ok(!log.includes(SECRET))
})

test('BB-15 SIGTERM menghentikan server dengan rapi, data bertahan setelah dinyalakan lagi', async () => {
  const started = Date.now()
  assert.equal(await stop(), 0)
  assert.ok(Date.now() - started < 3000, 'berhenti dalam 3 detik')

  await start()
  assert.doesNotMatch(log, /migrasi dijalankan/, 'migrasi tidak diulang')
  assert.match(await (await get('/')).text(), /\[UJI\] Subjek kotak hitam/)
})

test('BB-16 ALLOWED_HOSTS menambah nama host yang diterima', async () => {
  await stop()
  await start({ ALLOWED_HOSTS: 'wragad.test, Lain.Test' })
  assert.equal(await getWithHost('wragad.test'), 200)
  assert.equal(await getWithHost('lain.test'), 200)
  assert.equal(await getWithHost('jahat.example'), 403)
})

test('BB-17 tanpa WEBHOOK_SECRET, webhook menolak semua dan memberi tahu di log', async () => {
  await stop()
  await start({ WEBHOOK_SECRET: '' })
  assert.match(log, /WEBHOOK_SECRET kosong/)
  assert.equal((await post({ messageId: 'bb-2', from: 'a' }, 'Bearer ')).status, 401)
  assert.equal((await post({ messageId: 'bb-2', from: 'a' }, null)).status, 401)
})

test('BB-18 NODE_ENV=development tercatat di log', async () => {
  await stop()
  await start({ NODE_ENV: 'development' })
  assert.match(log, /Wragad \(development\)/)
})

test('BB-19 /metrics menyajikan hitungan dan angkanya naik setelah ada permintaan', async () => {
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

test('BB-20 /metrics tidak memuat isi email', async () => {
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

test('BB-21 mencatat transaksi lewat formulir, melihatnya di daftar dan di ringkasan bulan', async () => {
  const res = await postForm('/transaksi', trx())
  assert.equal(res.status, 303)
  const list = await (await get(res.headers.get('location'))).text()
  assert.match(list, /Transaksi tersimpan\./)
  assert.match(list, /\[UJI\] Toko kotak hitam/)
  assert.match(list, /Rp25\.000/)
  const month = await (await get('/bulan?bulan=2026-01')).text()
  assert.match(month, /<dt>Uang keluar<\/dt><dd>Rp25\.000<\/dd>/)
})

test('BB-22 formulir dari situs lain ditolak dan tidak mengubah data', async () => {
  assert.equal((await postForm('/transaksi', trx({ merchant: '[UJI] Dari situs lain' }), 'http://jahat.example')).status, 403)
  assert.equal((await postForm('/transaksi', trx({ merchant: '[UJI] Dari situs lain' }), null)).status, 403)
  assert.doesNotMatch(await (await get('/transaksi?bulan=2026-01')).text(), /Dari situs lain/)
})

test('BB-23 transaksi bertahan setelah server dimatikan dan dinyalakan lagi, lalu bisa dihapus dan diurungkan', async () => {
  await stop()
  await start()
  const list = await (await get('/transaksi?bulan=2026-01')).text()
  const id = list.match(/href="\/transaksi\/(\d+)"/)[1]
  const gone = await postForm(`/transaksi/${id}/hapus`, {})
  assert.doesNotMatch(await (await get(gone.headers.get('location'))).text(), /Toko kotak hitam/)
  await postForm(`/transaksi/${id}/pulihkan`, {})
  assert.match(await (await get('/transaksi?bulan=2026-01')).text(), /Toko kotak hitam/)
})

test('BB-24 menu membawa ke enam halaman yang semuanya ada', async () => {
  const home = await (await get('/')).text()
  const links = [...home.match(/<nav[^>]*>.*?<\/nav>/s)[0].matchAll(/href="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(links, ['/tinjau', '/', '/transaksi', '/bulan', '/sumber', '/pengaturan'])
  for (const link of links) assert.equal((await get(link)).status, 200, link)
})

test('BB-25 email dari penyedia yang dikenali berstatus belum diproses, dari pengirim lain diabaikan', async () => {
  await post({ messageId: 'bb-dikenal', from: 'Notifikasi <info@mail.seabank.co.id>', subject: '[UJI] dikenal' })
  await post({ messageId: 'bb-asing', from: 'promo@toko.test', subject: '[UJI] asing' })
  const home = await (await get('/')).text()
  const statusOf = (subject) => home.match(new RegExp(`${subject}.*?class="lencana[^"]*">([^<]+)<`, 's'))?.[1]
  assert.equal(statusOf('\\[UJI\\] dikenal'), 'Belum diproses')
  assert.equal(statusOf('\\[UJI\\] asing'), 'Diabaikan')
})

test('BB-26 penyedia yang dimatikan lewat layar Sumber membuat emailnya diabaikan, dan aturan itu bertahan', async () => {
  const sources = await (await get('/sumber')).text()
  const id = sources.match(/href="\/sumber\/(\d+)">\s*<span>\s*<span class="subjek">SeaBank/)[1]
  const saved = await postForm(`/sumber/${id}`, { nama: 'SeaBank', domain: 'seabank.co.id', kata_terima: '', kata_tolak: '' })
  assert.equal(saved.status, 303)
  await stop()
  await start()
  await post({ messageId: 'bb-mati', from: 'info@seabank.co.id', subject: '[UJI] setelah dimatikan' })
  assert.match(await (await get('/')).text(), /\[UJI\] setelah dimatikan.*?class="lencana[^"]*">Diabaikan</s)
})

test('BB-27 kategori yang ditambah di Pengaturan muncul di formulir transaksi', async () => {
  assert.doesNotMatch(await (await get('/transaksi/baru')).text(), /name="kategori"/)
  assert.equal((await postForm('/pengaturan/kategori', { nama: '[UJI] Kategori kotak hitam' })).status, 303)
  assert.match(await (await get('/transaksi/baru')).text(), /<option value="\d+">\[UJI\] Kategori kotak hitam<\/option>/)
  assert.equal((await postForm('/pengaturan/kategori', { nama: 'x' }, 'http://jahat.example')).status, 403)
})

test('BB-28 tanpa akun Gmail di environment tidak ada tombol tarik dan alamat /sinkron tidak ada', async () => {
  assert.doesNotMatch(await (await get('/')).text(), /action="\/sinkron"/)
  assert.equal((await postForm('/sinkron', {})).status, 404)
})
