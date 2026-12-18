// White box: panel notifikasi dan ikon menu (docs/22-spec-notification-panel.md). Halaman dirender lewat
// app.request dengan SQLite sungguhan di folder sementara. Semua nama dan jumlah adalah data uji [UJI].
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { monthRange, wibParts } from '../dist/waktu.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'
const NOW = new Date().toISOString()
const THIS_MONTH = wibParts(NOW).month

// wrap: mengubah store sebelum dipakai, untuk menjatuhkan satu operasi.
function setup(wrap = (store) => store) {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  const app = createApp(() => ({ store: wrap(store), webhookSecret: undefined, allowedHosts: ['localhost'] }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, fields = {}) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN },
      body: new URLSearchParams(fields).toString(),
    })
  return { store, get, post }
}

const html = async (response) => (await response).text()
// Tanpa blok <style>: teks di dalamnya bukan markup, tetapi regex tidak tahu itu.
const bare = (page) => page.replace(/<style>[\s\S]*?<\/style>/, '')
const panel = (page) => /<dialog\b[\s\S]*?<\/dialog>/.exec(bare(page))?.[0] ?? ''
const main = (page) => /<main[^>]*>([\s\S]*)<\/main>/.exec(page)?.[1] ?? ''

// Anggaran 75% terpakai, satu pemberitahuan di daftar. Nama kategori sengaja berisi tag untuk menguji escaping.
async function spendToSeventyFive(store, name = '[UJI] Makan') {
  await store.addCategory(name)
  await store.addBudget(1, 10000, NOW)
  await store.addTransaction(
    {
      occurredAt: monthRange(THIS_MONTH).from, amount: 8000, direction: 'keluar', merchant: '[UJI] Toko',
      account: null, categoryId: 1, note: null, source: 'manual',
    },
    NOW,
  )
}

const PAGES = ['/', '/transactions', '/transactions/new', '/accounts', '/budgets', '/review', '/inbox', '/sources', '/settings', '/more', '/notifications', '/no-such-page']

test('WB-281 every page carries one closed Notifications dialog that two buttons open, and neither is a link (PN-01, PN-02, PN-06, PN-08, PN-09)', async () => {
  const { get } = setup()
  // PN-09: tombol memberi umpan balik saat ditekan seperti tautan. Item menu ini dulu tautan dan mendapatkannya dari a:active.
  assert.match(/<style>([\s\S]*?)<\/style>/.exec(await html(get('/')))[1], /a:active, summary:active, button:active \{ opacity: 0\.7; \}/)
  for (const path of PAGES) {
    const page = bare(await html(get(path)))
    assert.equal(page.match(/<dialog\b/g)?.length, 1, `${path}: one dialog`)
    // Tertutup saat dimuat (tanpa atribut open), diberi nama oleh judulnya, dan ditutup oleh klik di luar panel.
    assert.match(page, /<dialog id="notices" class="panel" aria-labelledby="notices-title" closedby="any">/, path)
    assert.match(page, /<h2 id="notices-title">Notifications<\/h2>/, path)
    // Panel di luar <main>, supaya isi halaman dan isi panel dibaca terpisah.
    assert.ok(page.indexOf('<dialog') > page.indexOf('</main>'), `${path}: the dialog is after the page content`)

    // Dua pembuka: lonceng di bar atas HP dan butir menu di samping. Keduanya tombol yang menyebut dialognya.
    const openers = [...page.matchAll(/<button\b[^>]*\bcommand="show-modal"[^>]*>/g)].map((m) => m[0])
    assert.equal(openers.length, 2, `${path}: two openers`)
    for (const opener of openers) {
      assert.match(opener, /\btype="button"/, path)
      assert.match(opener, /\bcommandfor="notices"/, path)
      assert.match(opener, /\baria-haspopup="dialog"/, path)
    }
    assert.match(openers[0], /\bclass="lonceng"/, `${path}: the bell comes first, in the top bar`)
    assert.ok(page.indexOf(openers[0]) < page.indexOf('<header class="samping">'), path)
    assert.ok(page.indexOf(openers[1]) > page.indexOf('<header class="samping">'), `${path}: the menu item is in the side menu`)

    // Tidak ada lagi tautan ke halaman Notifications di menu atau bar (PN-06).
    assert.doesNotMatch(page, /<a [^>]*href="\/notifications"/, path)

    // Tombol Close: formulir method="dialog", fokus pertama, bernama, dengan ikon yang disembunyikan dari pembaca layar.
    assert.match(
      page,
      /<form method="dialog"><button class="panel-tutup" type="submit" autofocus="" aria-label="Close notifications"><svg class="ikon"[^>]*aria-hidden="true"/,
      path,
    )
  }
})

test('WB-282 the panel lists what the page lists, says so when there is nothing, and says so when this page did not count (PN-03)', async (t) => {
  const { store, get } = setup()
  // Belum ada apa-apa: keadaan kosong, sebagai h3 karena judul panel adalah h2.
  assert.match(panel(await html(get('/accounts'))), /<h3>Nothing needs your attention<\/h3>/)

  await spendToSeventyFive(store, '<img src=x onerror=1>[UJI] Makan')
  const page = await html(get('/accounts'))
  const dialog = panel(page)
  assert.doesNotMatch(page, /<img src=x/, 'the category name is escaped everywhere')
  assert.match(
    dialog,
    /<li><p>&lt;img src=x onerror=1&gt;\[UJI\] Makan has used 75% of its budget for [A-Za-z]+ \d{4}: Rp8\.000 of Rp10\.000\.<\/p>/,
  )
  assert.match(dialog, /<a href="\/budgets">Open Budgets<\/a>/)
  assert.match(
    dialog,
    /<form method="post" action="\/notifications\/dismiss"><input type="hidden" name="back" value="\/accounts"\/><input type="hidden" name="key" value="budget:1:\d{4}-\d{2}"\/><button class="tombol kedua" type="submit">Dismiss<\/button><\/form>/,
  )
  // Di panel daftarnya rata dengan panel, bukan kartu di dalam kartu.
  assert.match(dialog, /<ul class="daftar-notifikasi">/)
  assert.doesNotMatch(dialog, /kartu/)
  // Daftar yang sama muncul di halaman Notifications, dan panelnya mengikuti halaman tempat ia dibuka.
  assert.match(main(await html(get('/notifications'))), /<ul class="kartu daftar-notifikasi">/)
  assert.match(panel(await html(get('/transactions?month=2026-01'))), /name="back" value="\/transactions\?month=2026-01"/)

  // Penghitungan gagal: panel mengatakan halaman ini tidak menghitungnya, bukan mengaku tidak ada apa-apa.
  t.mock.method(console, 'error', () => {})
  const broken = setup((s) => ({ ...s, listBudgets: async () => { throw new Error('no such table: anggaran') } }))
  const failed = panel(await html(broken.get('/accounts')))
  assert.match(failed, /<h3>Notifications are not available on this page<\/h3>/)
  assert.doesNotMatch(failed, /Nothing needs your attention|<form method="post"/)
  // Halaman error tidak punya akses ke database sama sekali, jadi menyatakan hal yang sama.
  const missing = panel(await html(get('/no-such-page')))
  assert.match(missing, /<h3>Notifications are not available on this page<\/h3>/)
  assert.doesNotMatch(missing, /Nothing needs your attention/)
})

test('WB-283 Dismiss goes back to the page it was pressed on, never off the site, and to Notifications when no page is given (PN-05, PN-06)', async () => {
  const { store, post } = setup()
  await spendToSeventyFive(store)
  const key = `budget:1:${THIS_MONTH}`
  const cases = [
    ['/transactions?month=2026-01', '/transactions?month=2026-01'],
    ['/budgets', '/budgets'],
    ['//jahat.example', '/'],
    ['/\\jahat.example', '/'],
    ['https://jahat.example/', '/'],
    ['/\t//jahat.example', '/'],
    ['', '/'],
  ]
  for (const [back, expected] of cases) {
    const res = await post('/notifications/dismiss', { key, back })
    assert.equal(res.status, 303, JSON.stringify(back))
    assert.equal(res.headers.get('location'), expected, JSON.stringify(back))
  }
  // Formulir lama tidak membawa tujuan. Ia kembali ke halaman Notifications seperti sebelum ada panel.
  const old = await post('/notifications/dismiss', { key })
  assert.equal(old.status, 303)
  assert.equal(old.headers.get('location'), '/notifications')
})

test('WB-284 menu icons: one line style, the open page is solid, and an icon never stands alone without a name (IK-01, IK-02, IK-03, IK-05)', async () => {
  const { get } = setup()
  const page = await html(get('/budgets'))
  const css = /<style>([\s\S]*?)<\/style>/.exec(page)[1]
  // IK-02: satu gaya garis di kisi 24, tebal 2, ujung dan sambungan bulat.
  assert.match(css, /\.ikon \{[^}]*stroke-width: 2;[^}]*stroke-linecap: round;[^}]*stroke-linejoin: round;/)
  assert.doesNotMatch(css, /stroke-width: 1\.75|stroke-width: 2\.25/)
  assert.equal(page.match(/<svg class="ikon" viewBox="0 0 24 24"/g).length, page.match(/<svg\b/g).length, 'every icon is on the 24 grid')
  // IK-03: bentuk .isi terisi dan rincian .ko memakai warna latar butirnya, hanya di halaman yang sedang dibuka.
  assert.match(css, /\[aria-current="page"\] \.ikon \.isi \{ fill: currentColor; \}/)
  assert.match(css, /\[aria-current="page"\] \.ikon \.ko \{ stroke: var\(--ko, var\(--bg\)\); \}/)
  assert.match(css, /\.menu a\[aria-current="page"\], \.menu button\[aria-current="page"\] \{ --ko: var\(--surface\);/)
  assert.doesNotMatch(css, /\.ikon \{[^}]*fill: currentColor/, 'a page that is not open stays an outline')

  // IK-01: empat halaman yang ada di dua aplikasi menjadi rumah, kartu berdaftar, kartu bergaris, dan tiga batang.
  const menu = /<nav class="menu"[^>]*>.*?<\/nav>/s.exec(page)[0]
  // Isi svg tidak boleh melewati </svg>, kalau tidak tangkapannya melebar ke ikon butir sebelumnya.
  const icon = (label) => new RegExp(`<(?:a|button)\\b[^>]*>(<svg class="ikon"(?:(?!</svg>).)*</svg>)${label}`, 's').exec(menu)?.[1] ?? ''
  const shapes = (svg, cls) => svg.match(new RegExp(`<[a-z]+ class="${cls}"`, 'g'))?.length ?? 0
  assert.equal(shapes(icon('Overview'), 'isi'), 1, 'Overview: a house')
  assert.match(icon('Overview'), /<path class="isi" d="M4 10\.5/)
  assert.equal(shapes(icon('Transactions'), 'isi'), 1, 'Transactions: a card')
  assert.match(icon('Transactions'), /<path class="ko" d="M9 8h\.01M9 12h\.01M9 16h\.01M12\.5 8H16M12\.5 12H16M12\.5 16H16"/)
  assert.equal(shapes(icon('Accounts'), 'isi'), 1, 'Accounts: a card with a stripe')
  assert.match(icon('Accounts'), /<path class="ko" d="M3 10h18M7 15h4"/)
  assert.equal(shapes(icon('Budgets'), 'isi'), 3, 'Budgets: three bars')
  assert.equal(shapes(icon('Budgets'), 'ko'), 0, 'the bars have no detail to knock out')
  for (const label of ['Review', 'Notifications', 'Inbox', 'Senders', 'Settings']) assert.ok(shapes(icon(label), 'isi') >= 1, `${label} has a shape that fills`)

  // IK-05: tiap ikon berada di dalam kontrol yang punya teks atau nama, dan ikonnya sendiri disembunyikan dari pembaca layar.
  for (const path of PAGES) {
    const body = await html(get(path))
    for (const svg of body.match(/<svg\b[^>]*>/g)) assert.match(svg, /aria-hidden="true" focusable="false"/, `${path}: ${svg}`)
    for (const control of body.matchAll(/<(a|button)\b([^>]*)>((?:(?!<\/\1>).)*?<svg\b.*?)<\/\1>/gs)) {
      const label = control[3].replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '').trim()
      assert.ok(label !== '' || /aria-label="[^"]+"/.test(control[2]), `${path}: a control with an icon and no name: ${control[0].slice(0, 120)}`)
    }
  }
})

test('WB-285 a page that answers a failed POST sends Dismiss and the theme switch to the Overview, because its own address cannot be opened (PN-05)', async () => {
  const { store, get, post } = setup()
  await spendToSeventyFive(store)
  const backs = (page) => [...new Set([...bare(page).matchAll(/name="back" value="([^"]*)"/g)].map((m) => m[1]))]

  // /settings/name only accepts POST: opening the address the browser shows after a failed form would be "Page not found".
  const failed = await post('/settings/name', { nama: 'x'.repeat(61) })
  assert.equal(failed.status, 400)
  const page = await failed.text()
  assert.match(panel(page), /<form[^>]*action="\/notifications\/dismiss"/, 'the notice is in the panel, so Dismiss is there to test')
  assert.deepEqual(backs(page), ['/'], 'Dismiss and both theme switches')

  // A page opened with GET keeps its own address, query included.
  assert.deepEqual(backs(await html(get('/transactions?month=2026-01'))), ['/transactions?month=2026-01'])
})
