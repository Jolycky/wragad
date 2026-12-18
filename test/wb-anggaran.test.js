// White box: Budgets dan Notifications (docs/19-spec-budgets-notifications.md). Rute dipanggil lewat
// app.request dengan SQLite sungguhan di folder sementara. Semua nama dan jumlah adalah data uji [UJI].
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { budgetLevel, buildNotices, dismiss, isShown, readDismissed } from '../dist/notifikasi.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { daysLeft } from '../dist/web-anggaran.js'
import { monthRange, wibParts } from '../dist/waktu.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'
const NOW = new Date().toISOString()
const THIS_MONTH = wibParts(NOW).month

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

// Pengeluaran terkonfirmasi di bulan ini, satu jam sebelum sekarang supaya tidak jatuh ke bulan depan.
const spend = (store, categoryId, amount, over = {}) =>
  store.addTransaction(
    {
      occurredAt: monthRange(THIS_MONTH).from, amount, direction: 'keluar', merchant: '[UJI] Toko',
      account: null, categoryId, note: null, source: 'manual', ...over,
    },
    NOW,
  )

test('WB-230 budget levels use whole numbers, and days left count today (NT-01, AG-11)', () => {
  assert.equal(budgetLevel({ spent: 7499, amount: 10000 }), null)
  assert.equal(budgetLevel({ spent: 7500, amount: 10000 }), 75)
  assert.equal(budgetLevel({ spent: 8999, amount: 10000 }), 75)
  assert.equal(budgetLevel({ spent: 9000, amount: 10000 }), 90)
  assert.equal(budgetLevel({ spent: 12000, amount: 10000 }), 100)
  // 2 dari 3 adalah 66,67%: tidak boleh terbulatkan ke atas.
  assert.equal(budgetLevel({ spent: 2, amount: 3 }), null)
  assert.equal(daysLeft('2026-12-18'), 14)
  assert.equal(daysLeft('2026-12-31'), 1)
  assert.equal(daysLeft('2028-02-01'), 29)
})

test('WB-231 notices: one per budget at its highest level, then Review, then failed emails (NT-01..NT-04)', () => {
  const budget = (categoryId, category, spent) => ({ id: categoryId, categoryId, category, categoryIcon: null, categoryColor: null, amount: 100000, spent })
  const notices = buildNotices({
    month: '2026-12',
    budgets: [budget(1, '[UJI] Makan', 95000), budget(2, '[UJI] Kos', 10000), budget(3, '[UJI] Parkir', 100000)],
    waiting: 2,
    failed: 1,
  })
  assert.deepEqual(notices.map((n) => [n.key, n.weight, n.href]), [
    ['budget:1:2026-12', 90, '/budgets'],
    ['budget:3:2026-12', 100, '/budgets'],
    ['review', 2, '/review'],
    ['failed', 1, '/review'],
  ])
  assert.equal(notices[0].text, '[UJI] Makan has used 90% of its budget for December 2026: Rp95.000 of Rp100.000.')
  assert.equal(notices[1].text, '[UJI] Parkir has used its whole budget for December 2026: Rp100.000 of Rp100.000.')
  assert.equal(notices[2].text, '2 transactions are waiting for you to check in Review.')
  assert.equal(notices[3].text, '1 email could not be read. Review shows why.')
})

test('WB-232 a dismissed notice returns only when it gets worse, and stale entries are dropped (NT-11)', () => {
  const at = (weight) => [{ key: 'review', weight, text: '', href: '/review', action: '' }]
  let dismissed = dismiss(at(2), { 'budget:9:2026-11': 75 }, 'review')
  assert.deepEqual(dismissed, { review: 2 }, 'the old budget entry is gone')
  assert.equal(isShown(at(2)[0], dismissed), false)
  assert.equal(isShown(at(1)[0], dismissed), false, 'fewer waiting stays hidden')
  assert.equal(isShown(at(3)[0], dismissed), true, 'more waiting shows again')
  dismissed = dismiss([], dismissed, 'nothing')
  assert.deepEqual(dismissed, {}, 'when the notice is gone, its entry goes too')
  assert.deepEqual(readDismissed('{"review":2,"x":"y"}'), { review: 2 })
  for (const bad of ['[1]', 'null', 'not json']) assert.deepEqual(readDismissed(bad), {}, bad)
})

test('WB-233 Budgets screen: empty states, spent against the limit, over budget in words, and the total (AG-10..AG-12, AG-14)', async () => {
  const { store, get } = setup()
  assert.match(await (await get('/budgets')).text(), /<h2>Add a category first<\/h2>/)
  await store.addCategory('[UJI] Makan')
  await store.addCategory('[UJI] Parkir')
  assert.match(await (await get('/budgets')).text(), /<h2>No budgets yet<\/h2>/)

  await store.addBudget(1, 100000, NOW)
  await store.addBudget(2, 20000, NOW)
  await spend(store, 1, 40000)
  await spend(store, 2, 25000)
  // Yang menunggu di Tinjau tidak dihitung.
  await spend(store, 1, 99000, { status: 'perlu_ditinjau' })
  const html = await (await get('/budgets')).text()
  assert.match(html, /<div class="angka utama"><dt>Left to spend<\/dt><dd>Rp55\.000<\/dd>/)
  assert.match(html, /<span class="pengirim">Rp40\.000 of Rp100\.000<\/span><span class="batang k1" aria-hidden="true"><span style="width: 40%"><\/span><\/span><span class="status-anggaran">Rp60\.000 left, about Rp[\d.]+ a day for the (?:\d+ days left|last day)\.<\/span>/)
  assert.match(html, /<span class="batang k2 lewat" aria-hidden="true"><span style="width: 100%"><\/span><\/span><span class="status-anggaran tindakan">Over by Rp5\.000\.<\/span>/)
  assert.doesNotMatch(html, /href="\/budgets\/new"/, 'every category has a budget')
  // Bulan lalu tidak punya sisa per hari, dan bulan yang belum datang jatuh kembali ke bulan ini.
  const past = await (await get(`/budgets?month=${wibParts(new Date(Date.parse(monthRange(THIS_MONTH).from) - 1).toISOString()).month}`)).text()
  assert.match(past, /<span class="status-anggaran">Rp100\.000 left\.<\/span>/)
  assert.match(await (await get('/budgets?month=2999-12')).text(), /<strong aria-current="page">/)
})

test('WB-234 adding, changing, and removing a budget, with wrong input rejected (AG-13)', async () => {
  const { store, get, post } = setup()
  await store.addCategory('[UJI] Makan')
  const form = await (await get('/budgets/new')).text()
  assert.match(form, /<option value="1">\[UJI\] Makan<\/option>/)
  const wrong = await post('/budgets', { kategori_id: '7', jumlah: '1,5' })
  assert.equal(wrong.status, 400)
  const text = await wrong.text()
  assert.match(text, /Not saved\. 2 fields need fixing\./)
  assert.match(text, /id="f-kategori_id-salah">Fix this: Pick one of the categories in the list\./)
  assert.equal((await post('/budgets', { kategori_id: '1', jumlah: '1.500.000' })).status, 303)
  assert.match(await (await get('/budgets?saved')).text(), /Budget saved\./)
  assert.equal((await post('/budgets', { kategori_id: '1', jumlah: '5' })).status, 400, 'one budget per category')

  assert.match(await (await get('/budgets/1')).text(), /<h1>Budget for \[UJI\] Makan<\/h1>[\s\S]*value="1\.500\.000"/)
  assert.equal((await post('/budgets/1', { jumlah: '0' })).status, 400)
  assert.equal((await post('/budgets/1', { jumlah: '2.000.000' })).status, 303)
  const { from, to } = monthRange(THIS_MONTH)
  assert.equal((await store.listBudgets(from, to))[0].amount, 2000000)
  assert.equal((await post('/budgets/1/delete')).status, 303)
  assert.match(await (await get('/budgets?removed')).text(), /Budget removed\./)
  assert.equal((await get('/budgets/1')).status, 404)
  assert.equal((await post('/budgets/1/delete')).status, 404)
})

// Isi <main> saja. Panel notifikasi ada di setiap halaman (docs/22), jadi mencocokkan seluruh HTML akan lulus
// hanya karena panelnya, walaupun daftar di halamannya rusak.
const main = (html) => /<main[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? ''

test('WB-235 Notifications: empty state, count in the menu and the bell, dismiss hides it (NT-10, NT-20, NT-21)', async () => {
  const { store, get, post } = setup()
  const empty = await (await get('/notifications')).text()
  assert.match(main(empty), /<h2>Nothing needs your attention<\/h2>/)
  // Di halamannya sendiri lonceng ditandai sedang dibuka. Ia tombol yang membuka panel, bukan tautan (docs/22).
  assert.match(empty, /<button class="lonceng" type="button" aria-haspopup="dialog" aria-current="page" command="show-modal" commandfor="notices">/)

  await store.addCategory('[UJI] Makan')
  await store.addBudget(1, 10000, NOW)
  await spend(store, 1, 8000)
  const html = await (await get('/notifications')).text()
  assert.match(main(html), /<li><p>\[UJI\] Makan has used 75% of its budget for [A-Za-z]+ \d{4}: Rp8\.000 of Rp10\.000\.<\/p>/)
  assert.match(main(html), /<input type="hidden" name="back" value="\/notifications"\/><input type="hidden" name="key" value="budget:1:\d{4}-\d{2}"\/><button class="tombol kedua" type="submit">Dismiss<\/button>/)
  // Angka di menu samping dan di lonceng HP.
  const home = await (await get('/')).text()
  assert.match(home, /<button class="lonceng" type="button" aria-haspopup="dialog" command="show-modal" commandfor="notices"><svg[^>]*>.*?<\/svg><span class="sr">Notifications<\/span><span class="hitung" aria-hidden="true">1<\/span><span class="sr">, 1 new<\/span><\/button>/s)
  assert.match(home, /Notifications<span class="hitung" aria-hidden="true">1<\/span><span class="sr">, 1 new<\/span>/)

  assert.equal((await post('/notifications/dismiss', { key: `budget:1:${THIS_MONTH}` })).status, 303)
  assert.match(main(await (await get('/notifications')).text()), /Nothing needs your attention/)
  assert.doesNotMatch(await (await get('/')).text(), /, 1 new/)
  // Naik ke 90%: muncul lagi.
  await spend(store, 1, 1000)
  assert.match(main(await (await get('/notifications')).text()), /has used 90% of its budget/)
})
