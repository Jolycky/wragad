// White box: app.ts, web.tsx, dan metrics.ts. Rute dipanggil langsung lewat app.request,
// tanpa membuka port, dengan penyimpanan tiruan.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { createMetrics } from '../dist/metrics.js'
import { brokenStore, fakeStore } from './bantuan.js'

const SECRET = 'rahasia-uji-bukan-rahasia-sungguhan'

function setup(extra = {}) {
  const store = extra.store ?? fakeStore()
  const app = createApp(() => ({
    store,
    webhookSecret: SECRET,
    allowedHosts: ['localhost'],
    ...extra,
  }))
  const get = (path, headers) => app.request(`http://localhost${path}`, { headers })
  const post = (body, headers = { Authorization: `Bearer ${SECRET}` }) =>
    app.request('http://localhost/webhooks/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  return { app, store, get, post }
}

const row = (over = {}) => ({
  id: 1, status: 'baru', messageId: 'm1', receivedAt: '2026-01-01T17:30:00.000Z',
  sender: 'bank@contoh.test', envelopeSender: null, subject: 'Subjek uji',
  text: 'isi teks', html: null, headersJson: null, size: 8, ...over,
})

test('WB-30 /sehat menjawab "hidup"', async () => {
  const res = await setup().get('/sehat')
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'hidup')
})

test('WB-31 daftar kosong menampilkan state kosong', async () => {
  const html = await (await setup().get('/')).text()
  assert.match(html, /<div class="kosong"><h2>Belum ada email yang masuk<\/h2>/)
  assert.match(html, /<a class="tombol" href="\/sumber">\s*Atur pengirim yang dikenali\s*<\/a>/)
  assert.equal(html.match(/class="tombol"/g).length, 1, 'satu tombol utama')
  assert.match(html, /Penarik Gmail belum diatur\. Isi GMAIL_USER dan GMAIL_APP_PASSWORD di berkas \.env/)
  assert.match(html, /README, bagian &quot;Menarik email dari Gmail&quot;|README, bagian "Menarik email dari Gmail"/)
  assert.doesNotMatch(html, /action="\/sinkron"/, 'tanpa penarik tidak ada tombol tarik')
  assert.doesNotMatch(html, /class="daftar"/)
})

test('WB-32 daftar menampilkan subjek, pengirim, dan waktu dalam WIB', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  const html = await (await get('/')).text()
  assert.match(html, /Subjek uji/)
  assert.match(html, /bank@contoh\.test/)
  // 17.30 UTC tanggal 1 adalah 00.30 WIB tanggal 2.
  assert.match(html, /2 Jan 2026/)
  assert.match(html, /00\.30 WIB/)
  assert.match(html, /href="\/email\/1"/)
})

test('WB-33 email tanpa subjek diberi label', async () => {
  const { store, get } = setup()
  store.rows.push(row({ subject: null }))
  assert.match(await (await get('/')).text(), /\(tanpa subjek\)/)
  assert.match(await (await get('/email/1')).text(), /\(tanpa subjek\)/)
})

test('WB-34 halaman email menampilkan semua kolom', async () => {
  const { store, get } = setup()
  store.rows.push(row({ envelopeSender: 'amplop@contoh.test', html: '<p>isi</p>' }))
  const html = await (await get('/email/1')).text()
  for (const text of ['Subjek uji', 'amplop@contoh.test', 'm1', 'isi teks', 'Sumber HTML', '8 karakter']) {
    assert.ok(html.includes(text), text)
  }
})

test('WB-35 halaman email: tiga keadaan isi teks', async () => {
  const { store, get } = setup()
  store.rows.push(row({ id: 1, text: null }))
  store.rows.push(row({ id: 2, messageId: 'm2', text: null, html: null, size: 2_000_000 }))
  assert.match(await (await get('/email/1')).text(), /tidak punya versi teks/)
  assert.match(await (await get('/email/2')).text(), /tidak disimpan karena ukurannya di atas 1 MB/)
})

test('WB-36 isi dari luar ditampilkan sebagai huruf, bukan tag', async () => {
  const { store, get } = setup()
  store.rows.push(row({
    subject: '<script>alert(1)</script>',
    sender: '<img src=x onerror=alert(1)>',
    text: '</pre><script>alert(2)</script>',
    html: '<svg onload=alert(3)>',
  }))
  for (const path of ['/', '/email/1']) {
    const html = await (await get(path)).text()
    assert.doesNotMatch(html, /<script>alert|<img src=x|<svg onload/, path)
    assert.match(html, /&lt;script&gt;alert\(1\)/, path)
  }
})

test('WB-37 id yang bukan bilangan bulat positif dijawab 404', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  for (const id of ['0', '-1', '1.5', 'abc', '1%20OR%201=1', '99']) {
    const res = await get(`/email/${id}`)
    assert.equal(res.status, 404, id)
    assert.match(await res.text(), /Email tidak ditemukan/)
  }
})

test('WB-38 alamat yang tidak ada dijawab 404 dengan halaman penjelasan', async () => {
  const res = await setup().get('/tidak-ada')
  assert.equal(res.status, 404)
  assert.match(await res.text(), /Tidak ada halaman di alamat \/tidak-ada/)
})

test('WB-40 webhook: secret benar menyimpan, kiriman kedua "ganda"', async () => {
  const { store, post } = setup()
  const body = { messageId: 'w1', from: 'bank@contoh.test', subject: 'Uji' }
  assert.deepEqual(await (await post(body)).json(), { status: 'baru' })
  assert.deepEqual(await (await post(body)).json(), { status: 'ganda' })
  assert.equal(store.rows.length, 1)
})

test('WB-41 webhook: tanpa secret, secret salah, dan skema lain dijawab 401', async () => {
  const { store, post } = setup()
  const body = { messageId: 'w1', from: 'a' }
  for (const headers of [{}, { Authorization: 'Bearer salah' }, { Authorization: `Basic ${SECRET}` },
    { Authorization: `Bearer ${SECRET}x` }, { Authorization: `Bearer ${SECRET.slice(0, -1)}` }, { Authorization: 'Bearer ' }]) {
    assert.equal((await post(body, headers)).status, 401, JSON.stringify(headers))
  }
  assert.equal(store.rows.length, 0)
})

test('WB-42 webhook: secret yang belum dipasang menolak semua, termasuk secret kosong', async () => {
  for (const webhookSecret of [undefined, '']) {
    const { post } = setup({ webhookSecret })
    assert.equal((await post({ messageId: 'w1', from: 'a' }, { Authorization: 'Bearer ' })).status, 401)
    assert.equal((await post({ messageId: 'w1', from: 'a' }, {})).status, 401)
  }
})

test('WB-43 webhook: JSON rusak dan bentuk salah dijawab 400', async () => {
  const { post } = setup()
  for (const body of ['{rusak', 'halo', '[]', '{}', { messageId: 'a' }, { messageId: 'a', from: 'b', headers: 'x' }]) {
    const res = await post(body)
    assert.equal(res.status, 400, JSON.stringify(body))
    assert.match((await res.json()).error, /butuh JSON/)
  }
})

test('WB-44 webhook: badan di atas 5 MB dijawab 413 dan tidak disimpan', async () => {
  const { store, post } = setup()
  const res = await post({ messageId: 'w1', from: 'a', subject: 'S'.repeat(5_000_001) })
  assert.equal(res.status, 413)
  assert.equal(store.rows.length, 0)
})

test('WB-45 webhook hanya menerima POST', async () => {
  assert.equal((await setup().get('/webhooks/email')).status, 404)
})

test('WB-50 nama host di luar daftar ditolak di semua rute', async () => {
  const { app } = setup()
  for (const host of ['jahat.example', 'localhost.jahat.example', '127.0.0.1']) {
    for (const path of ['/', '/sehat', '/email/1']) {
      assert.equal((await app.request(`http://${host}${path}`)).status, 403, host + path)
    }
  }
  assert.equal((await app.request('http://localhost:8787/')).status, 200)
})

test('WB-51 tanpa daftar host (Cloudflare), nama host tidak diperiksa', async () => {
  const { app } = setup({ allowedHosts: undefined })
  assert.equal((await app.request('http://apa-saja.example/sehat')).status, 200)
})

test('WB-52 header keamanan terpasang di halaman biasa dan 404', async () => {
  const { get } = setup()
  for (const res of [await get('/'), await get('/tidak-ada')]) {
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/)
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.equal(res.headers.get('x-frame-options'), 'DENY')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  }
  assert.equal((await get('/')).headers.get('access-control-allow-origin'), null)
})

test('WB-60 error database: production menyembunyikan rincian', async () => {
  const res = await setup({ store: brokenStore() }).get('/')
  assert.equal(res.status, 500)
  const html = await res.text()
  assert.match(html, /Halaman gagal dimuat/)
  assert.doesNotMatch(html, /no such table/)
})

test('WB-61 error database: development menampilkan rincian', async () => {
  const res = await setup({ store: brokenStore(), showErrorDetail: true }).get('/')
  assert.equal(res.status, 500)
  assert.match(await res.text(), /no such table/)
})

test('WB-62 error di webhook dijawab JSON 500 tanpa rincian', async () => {
  const res = await setup({ store: brokenStore(), showErrorDetail: true }).post({ messageId: 'w1', from: 'a' })
  assert.equal(res.status, 500)
  assert.deepEqual(await res.json(), { error: 'gagal menyimpan email' })
})

// Hitungan untuk Prometheus: src/metrics.ts dan rute /metrics.

test('WB-70 render memakai format teks Prometheus, status diurutkan', () => {
  const m = createMetrics(() => 1_700_000_000_500)
  m.countRequest(404)
  m.countRequest(200)
  m.countRequest(200)
  m.countEmail('baru')
  const lines = m.render().split('\n').filter((l) => l && !l.startsWith('#'))
  assert.deepEqual(lines, [
    'wragad_http_requests_total{status="200"} 2',
    'wragad_http_requests_total{status="404"} 1',
    'wragad_emails_total{result="baru"} 1',
    'wragad_emails_total{result="ganda"} 0',
    'wragad_start_time_seconds 1700000000',
  ])
  assert.ok(m.render().endsWith('\n'))
})

test('WB-71 tanpa metrics, /metrics dijawab 404', async () => {
  assert.equal((await setup().get('/metrics')).status, 404)
})

test('WB-72 permintaan dihitung per status, termasuk 403 dan 500, kecuali /metrics sendiri', async () => {
  const metrics = createMetrics()
  const { app, get } = setup({ metrics })
  await get('/sehat')
  await get('/tidak-ada')
  await app.request('http://jahat.example/')
  await get('/metrics')
  const text = await (await get('/metrics')).text()
  assert.match(text, /wragad_http_requests_total\{status="200"\} 1\n/)
  assert.match(text, /wragad_http_requests_total\{status="404"\} 1\n/)
  assert.match(text, /wragad_http_requests_total\{status="403"\} 1\n/)

  const broken = createMetrics()
  await setup({ metrics: broken, store: brokenStore() }).get('/')
  assert.match(broken.render(), /wragad_http_requests_total\{status="500"\} 1\n/)
})

test('WB-73 email dihitung sebagai baru atau ganda, yang ditolak tidak dihitung', async () => {
  const metrics = createMetrics()
  const { post } = setup({ metrics })
  await post({ messageId: 'hitung-1', from: 'a@contoh.test' })
  await post({ messageId: 'hitung-1', from: 'a@contoh.test' })
  await post({ messageId: 'hitung-2', from: 'a@contoh.test' }, {})
  await post({ from: 'tanpa-id@contoh.test' })
  assert.match(metrics.render(), /wragad_emails_total\{result="baru"\} 1\n/)
  assert.match(metrics.render(), /wragad_emails_total\{result="ganda"\} 1\n/)
})

test('WB-74 /metrics ditolak untuk nama host asing', async () => {
  const { app } = setup({ metrics: createMetrics() })
  assert.equal((await app.request('http://jahat.example/metrics')).status, 403)
})

// Tampilan dasar. Nomor syarat (TP-xx) merujuk ke docs/10-spesifikasi-tampilan.md.

test('WB-80 kerangka: nama Wragad, menu enam halaman, tautan lompat, landmark, catatan draf di kaki (TP-01..05)', async () => {
  const html = await (await setup().get('/')).text()
  assert.match(html, /<p class="situs">Wragad<\/p>/)
  const nav = html.match(/<nav[^>]*>.*?<\/nav>/s)[0]
  const links = [...nav.matchAll(/<a href="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/g)].map((m) => [m[1], m[2]])
  assert.deepEqual(links, [
    ['/tinjau', 'Tinjau'],
    ['/', 'Email masuk'],
    ['/transaksi', 'Transaksi'],
    ['/bulan', 'Bulan ini'],
    ['/sumber', 'Sumber'],
    ['/pengaturan', 'Pengaturan'],
  ])
  assert.match(html, /<html lang="id">/)
  assert.equal(html.match(/<h1/g).length, 1)
  for (const tag of ['<header', '<nav', '<main id="isi"', '<footer']) assert.ok(html.includes(tag), tag)
  const firstFocusable = html.slice(html.indexOf('<body')).match(/<(a|button|input|select|textarea|summary)\b[^>]*>/)[0]
  assert.match(firstFocusable, /^<a [^>]*href="#isi"/, 'tautan lompat adalah elemen pertama yang bisa difokus')
  assert.ok(html.indexOf('masih draf') > html.indexOf('</main>'), 'catatan draf di kaki halaman')
})

test('WB-81 daftar dikelompokkan per hari menurut WIB (TP-10, TP-11)', async () => {
  const { store, get } = setup()
  store.rows.push(
    row({ id: 1, messageId: 'a', subject: 'Email A', receivedAt: '2026-01-01T10:00:00.000Z' }),
    row({ id: 2, messageId: 'b', subject: 'Email B', receivedAt: '2026-01-01T16:59:00.000Z' }),
    row({ id: 3, messageId: 'c', subject: 'Email C', receivedAt: '2026-01-01T17:30:00.000Z' }),
  )
  const html = await (await get('/')).text()
  const days = [...html.matchAll(/<h2 class="hari">([^<]+)<\/h2>/g)].map((m) => m[1])
  assert.deepEqual(days, ['Jumat, 2 Jan 2026', 'Kamis, 1 Jan 2026'])
  const [friday, thursday] = html.split('<h2 class="hari">').slice(1)
  assert.match(friday, /Email C/)
  assert.match(thursday, /Email B.*Email A/s)
})

test('WB-82 baris memuat subjek, pengirim, jam, dan status untuk manusia, dengan ringkasan di atas (TP-12, TP-13, TP-16)', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  const html = await (await get('/')).text()
  assert.match(html, /<span class="subjek">Subjek uji<\/span>/)
  assert.match(html, /<span class="pengirim">bank@contoh\.test<\/span>/)
  assert.match(html, /<span class="jam">00\.30 WIB<\/span>/)
  assert.match(html, /<span class="lencana">Belum diproses<\/span>/)
  assert.match(html, /Menampilkan 1 email terbaru\. Yang terakhir masuk Jumat, 2 Jan 2026 pukul 00\.30 WIB\./)
  assert.ok(html.indexOf('Menampilkan 1 email') < html.indexOf('class="daftar"'), 'ringkasan di atas daftar')
})

test('WB-83 hanya status gagal yang memakai aksen, status asing ditampilkan apa adanya (TP-14, TP-15)', async () => {
  const { store, get } = setup()
  store.rows.push(
    row({ id: 1, messageId: 'a', status: 'gagal' }),
    row({ id: 2, messageId: 'b', status: 'terparse' }),
    row({ id: 3, messageId: 'c', status: 'status-asing' }),
  )
  const html = await (await get('/')).text()
  assert.match(html, /<span class="lencana tindakan">Gagal dibaca<\/span>/)
  assert.match(html, /<span class="lencana">Terbaca<\/span>/)
  assert.match(html, /<span class="lencana">status-asing<\/span>/)
  assert.equal(html.match(/lencana tindakan"/g).length, 1)
})

test('WB-84 rincian: yang dibaca manusia di atas, rincian teknis terlipat (TP-20, TP-21)', async () => {
  const { store, get } = setup()
  store.rows.push(row({ envelopeSender: 'pantul@contoh.test' }))
  const html = await (await get('/email/1')).text()
  const [top, technical] = html.split('<summary>Rincian teknis</summary>')
  assert.match(top, /<h1>Subjek uji<\/h1>/)
  assert.match(top, /Belum diproses/)
  assert.ok(top.trimEnd().endsWith('<details>'), 'Rincian teknis berada di dalam details yang tertutup')
  assert.match(top, /bank@contoh\.test/)
  assert.match(top, /2 Jan 2026/)
  assert.doesNotMatch(top, /Message-ID|pantul@contoh\.test/)
  assert.match(technical, /Message-ID.*m1.*Dikirim dari server.*pantul@contoh\.test.*Ukuran isi/s)
  assert.doesNotMatch(html, /<details open/)
})

test('WB-85 halaman 500 berlencana "Butuh tindakan", halaman 404 tidak (TP-30)', async () => {
  const broken = await (await setup({ store: brokenStore() }).get('/')).text()
  assert.match(broken, /<span class="lencana tindakan">Butuh tindakan<\/span>/)
  for (const path of ['/tidak-ada', '/email/999']) {
    assert.doesNotMatch(await (await setup().get(path)).text(), /Butuh tindakan/, path)
  }
})

test('WB-86 halaman tidak memuat skrip, gambar, font, atau lembar gaya dari luar (TP-40)', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  for (const path of ['/', '/email/1', '/tidak-ada']) {
    const html = await (await get(path)).text()
    assert.doesNotMatch(html, /<script|<img|<link|<iframe|<object|<embed/i, path)
    assert.doesNotMatch(html, /url\(|@import|@font-face/i, path)
    assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//i, path)
  }
})
