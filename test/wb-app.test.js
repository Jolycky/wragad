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

test('WB-30 /sehat answers "hidup"', async () => {
  const res = await setup().get('/sehat')
  assert.equal(res.status, 200)
  assert.equal(await res.text(), 'hidup')
})

test('WB-31 an empty list shows the empty state', async () => {
  const html = await (await setup().get('/inbox')).text()
  assert.match(html, /<div class="kosong"><h2>No emails have arrived yet<\/h2>/)
  assert.match(html, /<a class="tombol" href="\/sources">\s*Set up recognized senders\s*<\/a>/)
  assert.equal(html.match(/class="tombol"/g).length, 1, 'one primary button')
  assert.match(html, /Gmail is not connected\. Fill in GMAIL_USER and GMAIL_APP_PASSWORD in the \.env file/)
  assert.match(html, /README, section &quot;Pulling email from Gmail&quot;|README, section "Pulling email from Gmail"/)
  assert.doesNotMatch(html, /action="\/sync"/, 'without a Gmail sync there is no pull button')
  assert.doesNotMatch(html, /class="daftar"/)
})

test('WB-32 the list shows subject, sender, and time in WIB', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  const html = await (await get('/inbox')).text()
  assert.match(html, /Subjek uji/)
  assert.match(html, /bank@contoh\.test/)
  // 17.30 UTC tanggal 1 adalah 00.30 WIB tanggal 2.
  assert.match(html, /2 Jan 2026/)
  assert.match(html, /00:30 WIB/)
  assert.match(html, /href="\/email\/1"/)
})

test('WB-33 an email without a subject gets a label', async () => {
  const { store, get } = setup()
  store.rows.push(row({ subject: null }))
  assert.match(await (await get('/inbox')).text(), /\(no subject\)/)
  assert.match(await (await get('/email/1')).text(), /\(no subject\)/)
})

test('WB-34 the email page shows every field', async () => {
  const { store, get } = setup()
  store.rows.push(row({ envelopeSender: 'amplop@contoh.test', html: '<p>isi</p>' }))
  const html = await (await get('/email/1')).text()
  for (const text of ['Subjek uji', 'amplop@contoh.test', 'm1', 'isi teks', 'HTML source', '8 characters']) {
    assert.ok(html.includes(text), text)
  }
})

test('WB-35 the email page: three states of the text body', async () => {
  const { store, get } = setup()
  store.rows.push(row({ id: 1, text: null }))
  store.rows.push(row({ id: 2, messageId: 'm2', text: null, html: null, size: 2_000_000 }))
  assert.match(await (await get('/email/1')).text(), /has no text version/)
  assert.match(await (await get('/email/2')).text(), /was not saved because it is larger than 1 MB/)
})

test('WB-36 outside content is shown as text, not tags', async () => {
  const { store, get } = setup()
  store.rows.push(row({
    subject: '<script>alert(1)</script>',
    sender: '<img src=x onerror=alert(1)>',
    text: '</pre><script>alert(2)</script>',
    html: '<svg onload=alert(3)>',
  }))
  for (const path of ['/inbox', '/email/1']) {
    const html = await (await get(path)).text()
    assert.doesNotMatch(html, /<script>alert|<img src=x|<svg onload/, path)
    assert.match(html, /&lt;script&gt;alert\(1\)/, path)
  }
})

test('WB-37 an id that is not a positive integer gets a 404', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  for (const id of ['0', '-1', '1.5', 'abc', '1%20OR%201=1', '99']) {
    const res = await get(`/email/${id}`)
    assert.equal(res.status, 404, id)
    assert.match(await res.text(), /Email not found/)
  }
})

test('WB-38 a missing address gets a 404 with an explanation page', async () => {
  const res = await setup().get('/tidak-ada')
  assert.equal(res.status, 404)
  assert.match(await res.text(), /There is no page at \/tidak-ada/)
})

test('WB-40 webhook: the right secret saves, the second submission is "ganda"', async () => {
  const { store, post } = setup()
  const body = { messageId: 'w1', from: 'bank@contoh.test', subject: 'Uji' }
  assert.deepEqual(await (await post(body)).json(), { status: 'baru' })
  assert.deepEqual(await (await post(body)).json(), { status: 'ganda' })
  assert.equal(store.rows.length, 1)
})

test('WB-41 webhook: no secret, a wrong secret, and other schemes get a 401', async () => {
  const { store, post } = setup()
  const body = { messageId: 'w1', from: 'a' }
  for (const headers of [{}, { Authorization: 'Bearer salah' }, { Authorization: `Basic ${SECRET}` },
    { Authorization: `Bearer ${SECRET}x` }, { Authorization: `Bearer ${SECRET.slice(0, -1)}` }, { Authorization: 'Bearer ' }]) {
    assert.equal((await post(body, headers)).status, 401, JSON.stringify(headers))
  }
  assert.equal(store.rows.length, 0)
})

test('WB-42 webhook: an unset secret rejects everything, including an empty secret', async () => {
  for (const webhookSecret of [undefined, '']) {
    const { post } = setup({ webhookSecret })
    assert.equal((await post({ messageId: 'w1', from: 'a' }, { Authorization: 'Bearer ' })).status, 401)
    assert.equal((await post({ messageId: 'w1', from: 'a' }, {})).status, 401)
  }
})

test('WB-43 webhook: broken JSON and wrong shapes get a 400', async () => {
  const { post } = setup()
  for (const body of ['{rusak', 'halo', '[]', '{}', { messageId: 'a' }, { messageId: 'a', from: 'b', headers: 'x' }]) {
    const res = await post(body)
    assert.equal(res.status, 400, JSON.stringify(body))
    assert.match((await res.json()).error, /needs JSON/)
  }
})

test('WB-44 webhook: a body over 5 MB gets a 413 and is not saved', async () => {
  const { store, post } = setup()
  const res = await post({ messageId: 'w1', from: 'a', subject: 'S'.repeat(5_000_001) })
  assert.equal(res.status, 413)
  assert.equal(store.rows.length, 0)
})

test('WB-45 the webhook accepts only POST', async () => {
  assert.equal((await setup().get('/webhooks/email')).status, 404)
})

test('WB-50 host names outside the list are rejected on every route', async () => {
  const { app } = setup()
  for (const host of ['jahat.example', 'localhost.jahat.example', '127.0.0.1']) {
    for (const path of ['/inbox', '/sehat', '/email/1']) {
      assert.equal((await app.request(`http://${host}${path}`)).status, 403, host + path)
    }
  }
  assert.equal((await app.request('http://localhost:8787/inbox')).status, 200)
})

test('WB-51 without a host list (Cloudflare), host names are not checked', async () => {
  const { app } = setup({ allowedHosts: undefined })
  assert.equal((await app.request('http://apa-saja.example/sehat')).status, 200)
})

test('WB-52 security headers are set on normal pages and on the 404', async () => {
  const { get } = setup()
  for (const res of [await get('/inbox'), await get('/tidak-ada')]) {
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/)
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.equal(res.headers.get('x-frame-options'), 'DENY')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  }
  assert.equal((await get('/inbox')).headers.get('access-control-allow-origin'), null)
})

test('WB-60 database error: production hides the details', async () => {
  const res = await setup({ store: brokenStore() }).get('/inbox')
  assert.equal(res.status, 500)
  const html = await res.text()
  assert.match(html, /The page could not load/)
  assert.doesNotMatch(html, /no such table/)
})

test('WB-61 database error: development shows the details', async () => {
  const res = await setup({ store: brokenStore(), showErrorDetail: true }).get('/inbox')
  assert.equal(res.status, 500)
  assert.match(await res.text(), /no such table/)
})

test('WB-62 a webhook error gets a JSON 500 without details', async () => {
  const res = await setup({ store: brokenStore(), showErrorDetail: true }).post({ messageId: 'w1', from: 'a' })
  assert.equal(res.status, 500)
  assert.deepEqual(await res.json(), { error: 'failed to save the email' })
})

// Hitungan untuk Prometheus: src/metrics.ts dan rute /metrics.

test('WB-70 render uses the Prometheus text format, with statuses sorted', () => {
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

test('WB-71 without metrics, /metrics gets a 404', async () => {
  assert.equal((await setup().get('/metrics')).status, 404)
})

test('WB-72 requests are counted per status, including 403 and 500, except /metrics itself', async () => {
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
  await setup({ metrics: broken, store: brokenStore() }).get('/inbox')
  assert.match(broken.render(), /wragad_http_requests_total\{status="500"\} 1\n/)
})

test('WB-73 emails are counted as baru or ganda, rejected ones are not counted', async () => {
  const metrics = createMetrics()
  const { post } = setup({ metrics })
  await post({ messageId: 'hitung-1', from: 'a@contoh.test' })
  await post({ messageId: 'hitung-1', from: 'a@contoh.test' })
  await post({ messageId: 'hitung-2', from: 'a@contoh.test' }, {})
  await post({ from: 'tanpa-id@contoh.test' })
  assert.match(metrics.render(), /wragad_emails_total\{result="baru"\} 1\n/)
  assert.match(metrics.render(), /wragad_emails_total\{result="ganda"\} 1\n/)
})

test('WB-74 /metrics is rejected for unknown host names', async () => {
  const { app } = setup({ metrics: createMetrics() })
  assert.equal((await app.request('http://jahat.example/metrics')).status, 403)
})

// Tampilan dasar. Nomor syarat (TP-xx) merujuk ke docs/10-spesifikasi-tampilan.md.

// Isi tiap tautan di sebuah menu, tanpa ikon dan tag: [alamat, label, sedang dibuka?].
const menuLinks = (html, cls) =>
  [...html.match(new RegExp(`<nav class="${cls}"[^>]*>.*?</nav>`, 's'))[0].matchAll(/<a href="([^"]+)"([^>]*)>(.*?)<\/a>/gs)].map(
    (m) => [m[1], m[3].replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '').trim(), m[2].includes('aria-current="page"')],
  )

test('WB-80 frame: Wragad name, side menu and tab bar, skip link, landmarks, draft note in the footer (TP-01..05, LN-12, LN-21, LN-25)', async () => {
  const html = await (await setup().get('/inbox')).text()
  assert.match(html, /<p class="situs">Wragad<\/p>/)
  assert.deepEqual(menuLinks(html, 'menu'), [
    ['/', 'Overview', false],
    ['/transactions', 'Transactions', false],
    ['/accounts', 'Accounts', false],
    ['/budgets', 'Budgets', false],
    ['/review', 'Review', false],
    ['/inbox', 'Inbox', true],
    ['/sources', 'Senders', false],
    ['/settings', 'Settings', false],
  ])
  // Notifications is the one item that is not a link: its button opens the panel, last in the first group (docs/22, PN-01).
  const menu = html.match(/<nav class="menu"[^>]*>.*?<\/nav>/s)[0]
  assert.match(menu, /<a href="\/review"[^>]*>.*?<\/a><\/li><li><button type="button" aria-haspopup="dialog" command="show-modal" commandfor="notices"><svg[^>]*>.*?<\/svg>Notifications<\/button><\/li><\/ul><ul><li><a href="\/inbox"/s)
  // Di tab bawah, Inbox ada di dalam More, jadi More yang ditandai sedang dibuka.
  assert.deepEqual(menuLinks(html, 'tab'), [
    ['/', 'Overview', false],
    ['/transactions', 'Transactions', false],
    ['/transactions/new', 'Add', false],
    ['/review', 'Review', false],
    ['/more', 'More', true],
  ])
  assert.match(html, /viewport-fit=cover/)
  assert.match(html, /<html lang="en">/)
  assert.equal(html.match(/<h1/g).length, 1)
  for (const tag of ['<header', '<nav', '<main id="isi"', '<footer']) assert.ok(html.includes(tag), tag)
  const firstFocusable = html.slice(html.indexOf('<body')).match(/<(a|button|input|select|textarea|summary)\b[^>]*>/)[0]
  assert.match(firstFocusable, /^<a [^>]*href="#isi"/, 'the skip link is the first focusable element')
  assert.ok(html.indexOf('Draft design') > html.indexOf('</main>'), 'draft note in the page footer')
})

test('WB-87 More lists the pages that do not fit in the tab bar, and More stays marked on them (LN-03, LN-25)', async () => {
  const { get } = setup()
  const more = await (await get('/more')).text()
  assert.match(more, /<h1>More<\/h1>/)
  const rows = [...more.matchAll(/<a href="([^"]+)"><span><span class="subjek">([^<]+)<\/span><span class="pengirim">[^<]+<\/span>/g)]
  assert.deepEqual(rows.map((m) => [m[1], m[2]]), [['/accounts', 'Accounts'], ['/budgets', 'Budgets'], ['/inbox', 'Inbox'], ['/sources', 'Senders'], ['/settings', 'Settings']])
  for (const path of ['/more', '/accounts', '/budgets', '/inbox', '/sources', '/sources/new', '/settings']) {
    const tab = menuLinks(await (await get(path)).text(), 'tab')
    assert.deepEqual(tab.filter((t) => t[2]).map((t) => t[0]), ['/more'], path)
  }
})

test('WB-81 the list is grouped by WIB day (TP-10, TP-11)', async () => {
  const { store, get } = setup()
  store.rows.push(
    row({ id: 1, messageId: 'a', subject: 'Email A', receivedAt: '2026-01-01T10:00:00.000Z' }),
    row({ id: 2, messageId: 'b', subject: 'Email B', receivedAt: '2026-01-01T16:59:00.000Z' }),
    row({ id: 3, messageId: 'c', subject: 'Email C', receivedAt: '2026-01-01T17:30:00.000Z' }),
  )
  const html = await (await get('/inbox')).text()
  const days = [...html.matchAll(/<h2 class="hari">([^<]+)<\/h2>/g)].map((m) => m[1])
  assert.deepEqual(days, ['Friday, 2 Jan 2026', 'Thursday, 1 Jan 2026'])
  const [friday, thursday] = html.split('<h2 class="hari">').slice(1)
  assert.match(friday, /Email C/)
  assert.match(thursday, /Email B.*Email A/s)
})

test('WB-82 rows hold subject, sender, time, and a human status, with a summary above (TP-12, TP-13, TP-16)', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  const html = await (await get('/inbox')).text()
  assert.match(html, /<span class="subjek">Subjek uji<\/span>/)
  assert.match(html, /<span class="pengirim">bank@contoh\.test<\/span>/)
  assert.match(html, /<span class="jam">00:30 WIB<\/span>/)
  assert.match(html, /<span class="lencana">Waiting to be read<\/span>/)
  assert.match(html, /Showing the latest 1 email\. The newest arrived on Friday, 2 Jan 2026 at 00:30 WIB\./)
  assert.ok(html.indexOf('Showing the latest 1 email') < html.indexOf('class="daftar"'), 'summary above the list')
})

test('WB-83 only the gagal status uses the accent, unknown statuses are shown as they are (TP-14, TP-15)', async () => {
  const { store, get } = setup()
  store.rows.push(
    row({ id: 1, messageId: 'a', status: 'gagal' }),
    row({ id: 2, messageId: 'b', status: 'terparse' }),
    row({ id: 3, messageId: 'c', status: 'status-asing' }),
  )
  const html = await (await get('/inbox')).text()
  assert.match(html, /<span class="lencana tindakan">Couldn(&#39;|')t read<\/span>/)
  assert.match(html, /<span class="lencana">Read<\/span>/)
  assert.match(html, /<span class="lencana">status-asing<\/span>/)
  assert.equal(html.match(/lencana tindakan"/g).length, 1)
})

test('WB-84 detail: what people read is on top, technical details are folded (TP-20, TP-21)', async () => {
  const { store, get } = setup()
  store.rows.push(row({ envelopeSender: 'pantul@contoh.test' }))
  const html = await (await get('/email/1')).text()
  const [top, technical] = html.split('<summary>Technical details</summary>')
  assert.match(top, /<h1>Subjek uji<\/h1>/)
  assert.match(top, /Waiting to be read/)
  assert.ok(top.trimEnd().endsWith('<details>'), 'Technical details sit inside a closed details element')
  assert.match(top, /bank@contoh\.test/)
  assert.match(top, /2 Jan 2026/)
  assert.doesNotMatch(top, /Message-ID|pantul@contoh\.test/)
  assert.match(technical, /Message-ID.*m1.*Sent from server.*pantul@contoh\.test.*Body size/s)
  assert.doesNotMatch(html, /<details open/)
})

test('WB-85 the 500 page has a "Needs action" badge, the 404 page does not (TP-30)', async () => {
  const broken = await (await setup({ store: brokenStore() }).get('/inbox')).text()
  assert.match(broken, /<span class="lencana tindakan">Needs action<\/span>/)
  for (const path of ['/tidak-ada', '/email/999']) {
    assert.doesNotMatch(await (await setup().get(path)).text(), /Needs action/, path)
  }
})

test('WB-86 pages load no outside scripts, images, fonts, or stylesheets (TP-40)', async () => {
  const { store, get } = setup()
  store.rows.push(row())
  for (const path of ['/inbox', '/email/1', '/tidak-ada']) {
    const html = await (await get(path)).text()
    assert.doesNotMatch(html, /<script|<img|<link|<iframe|<object|<embed/i, path)
    assert.doesNotMatch(html, /url\(|@import|@font-face/i, path)
    assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//i, path)
  }
})

// Ditemukan lewat penjelajahan di 375 px (docs/20-spec-pengujian.md): tautan Edit selebar 28 px, tautan di kabar
// setinggi 19 px, dan angka Net patah di tengah. Ini mengunci aturannya di lembar gaya.
test('WB-270 links beside a button or in a notice are 44 px targets, and the number cards stay wide enough for amounts like −Rp12.345.678 (docs/03)', async () => {
  const { get } = setup()
  const css = (await (await get('/')).text()).match(/<style>([\s\S]*?)<\/style>/)[1]
  const block = (selector) => {
    const found = css.match(new RegExp(`(?:^|\\n|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))
    assert.ok(found, `a rule for ${selector}`)
    return found[1]
  }
  for (const selector of ['.legenda a', '.aksi a:not(.tombol)']) {
    assert.match(block(selector), /min-width: 44px/, `${selector} is at least 44 px wide`)
    assert.match(block(selector), /min-height: 44px/, `${selector} is at least 44 px tall`)
  }
  assert.match(block('.kabar p a'), /min-height: 44px/, 'the link at the end of a notice is at least 44 px tall')
  // "−Rp12.345.678" at 1.25rem is 153 px wide, so a small card needs about 187 px with its padding and border.
  // One column on a phone, two small cards from 34rem (about 234 px), and three across only where each keeps about
  // 200 px: from 48rem without the side menu, and from 66rem with it (measured: 200 px at 768, 205 px at 1056).
  assert.match(block('.total'), /grid-template-columns: 1fr;/, 'one column by default')
  assert.match(css, /@media \(min-width: 34rem\) \{[^@]*?\.total \{ grid-template-columns: 1fr 1fr; \}/, 'two columns from 34rem')
  assert.equal(css.split('grid-template-columns: 1.4fr 1fr 1fr').length, 2, 'one rule makes the three columns')
  const header = css.slice(0, css.indexOf('grid-template-columns: 1.4fr 1fr 1fr')).split('@media').pop().split('{')[0].trim()
  assert.equal(header, '(min-width: 48rem) and (max-width: 59.99rem), (min-width: 66rem)', 'three across only where the small cards keep their width')
})

// Tombol tema (Light dan Dark). Pilihan hanya cookie "theme". Tanpa cookie tampilan mengikuti perangkat.
test('WB-271 the theme switch: the cookie sets data-theme, a bad cookie is ignored, and POST /theme only accepts light or dark and a path inside the app', async () => {
  const { app, get } = setup()
  // /more tidak memakai penyimpan, jadi halamannya jadi dengan penyimpan tiruan. Lembar gaya dibuang supaya yang dicari adalah isi halaman.
  const page = async (cookie, path = '/more') => (await (await get(path, cookie ? { Cookie: cookie } : undefined)).text()).replace(/<style>[\s\S]*?<\/style>/, '')

  // Tanpa cookie: tidak ada data-theme dan tidak ada tombol yang ditandai tekan.
  const plain = await page()
  assert.match(plain, /<html lang="en">/)
  assert.match(plain, /<button type="submit" name="mode" value="light" aria-label="Light mode">/)
  assert.match(plain, /<button type="submit" name="mode" value="dark" aria-label="Dark mode">/)
  assert.doesNotMatch(plain, /aria-pressed/)
  // Satu di bilah atas HP, satu di menu samping.
  assert.equal(plain.split('action="/theme"').length, 3)

  // Dengan cookie: data-theme terisi dan tombolnya ditandai.
  const dark = await page('theme=dark')
  assert.match(dark, /<html lang="en" data-theme="dark">/)
  assert.match(dark, /value="light" aria-label="Light mode" aria-pressed="false"/)
  assert.match(dark, /value="dark" aria-label="Dark mode" aria-pressed="true"/)
  assert.match(await page('theme=light'), /<html lang="en" data-theme="light">/)
  // Nilai lain diabaikan, dan tidak pernah masuk ke halaman.
  for (const bad of ['theme=blue', 'theme=%3Cscript%3E', 'theme=']) {
    const html = await page(bad)
    assert.doesNotMatch(html, /data-theme/, bad)
    assert.doesNotMatch(html, /<script/, bad)
  }
  // Tombol mengembalikan pemakai ke halaman yang sama, termasuk bulan yang dipilih.
  assert.match(await page(undefined, '/more?month=2026-03'), /name="back" value="\/more\?month=2026-03"/)

  const send = (fields, headers = { Origin: 'http://localhost' }) =>
    app.request('http://localhost/theme', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(fields).toString(),
    })
  const ok = await send({ mode: 'dark', back: '/budgets?month=2026-03' })
  assert.equal(ok.status, 303)
  assert.equal(ok.headers.get('location'), '/budgets?month=2026-03')
  const cookie = ok.headers.get('set-cookie')
  for (const part of ['theme=dark', 'Path=/', 'Max-Age=31536000', 'HttpOnly', 'SameSite=Lax']) assert.match(cookie, new RegExp(part), part)

  // Tujuan di luar aplikasi diganti beranda. "//host" dan "/\host" dianggap alamat situs lain oleh browser.
  for (const back of ['//jahat.example', '/\\jahat.example', 'https://jahat.example', 'budgets', '/a\r\nSet-Cookie: x=1', '', '/\t//jahat.example', '/\n/jahat.example', '/\u0001x', '/x\u007f']) {
    assert.equal((await send({ mode: 'light', back })).headers.get('location'), '/', JSON.stringify(back))
  }
  assert.equal((await send({ mode: 'light' })).headers.get('location'), '/', 'no back at all')

  // Nilai mode selain light dan dark: kembali seperti biasa, tanpa cookie.
  for (const mode of ['blue', '', 'DARK']) {
    const res = await send({ mode, back: '/accounts' })
    assert.equal(res.status, 303, mode)
    assert.equal(res.headers.get('set-cookie'), null, `no cookie for mode "${mode}"`)
  }
  // Badan permintaan yang terlalu besar ditolak sebelum dibaca, seperti di formulir lain.
  const huge = await send({ mode: 'dark', back: `/${'a'.repeat(30_000)}` })
  assert.equal(huge.status, 413)
  assert.equal(huge.headers.get('set-cookie'), null)
  // Formulir dari situs lain ditolak, jadi situs lain tidak bisa mengganti tema.
  const foreign = await send({ mode: 'dark' }, { Origin: 'http://jahat.example' })
  assert.equal(foreign.status, 403)
  assert.equal(foreign.headers.get('set-cookie'), null)
})

test('WB-272 the dark colours are written once and used twice: by the Dark button and by a dark device that has not chosen', async () => {
  const { get } = setup()
  const css = (await (await get('/')).text()).match(/<style>([\s\S]*?)<\/style>/)[1]
  const forced = /:root\[data-theme="dark"\] \{ color-scheme: dark;([^}]*)\}/.exec(css)?.[1]
  const automatic = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{([^}]*)\}/.exec(css)?.[1]
  assert.ok(forced && automatic, 'both dark blocks exist')
  assert.equal(forced.replace(/\s+/g, ' ').trim(), automatic.replace(/\s+/g, ' ').trim(), 'the same tokens in both')
  for (const token of ['--bg', '--surface', '--fg', '--muted', '--garis', '--batas', '--kanvas', '--aksen', '--aksen-latar', '--aksen-batas', '--k1', '--k7']) {
    assert.match(forced, new RegExp(`${token}: #`), `${token} has a dark value`)
  }
  // Light stays the default, and the Light button pins it even on a dark device.
  assert.match(css, /:root\[data-theme="light"\] \{ color-scheme: light; \}/)
  assert.doesNotMatch(css.split('--k7:')[0].split(':root {')[1] ?? '', /prefers-color-scheme/)
})
