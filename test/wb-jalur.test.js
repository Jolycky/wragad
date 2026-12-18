// White box: analisis jalur dasar untuk enam fungsi yang paling bercabang (docs/20-spec-pengujian.md).
// Tiap tes memuat satu jalur dasar per cabang keputusan, dan namanya memakai kode jalur (P1, P2, ...)
// yang sama dengan tabel di dokumen. Semua nama dan jumlah adalah data uji berlabel [UJI].
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { ingest, MAX_BODY_BYTES } from '../dist/ingest.js'
import { parseBalance } from '../dist/money.js'
import { budgetLevel, buildNotices, readDismissed } from '../dist/notifikasi.js'
import { classify } from '../dist/providers.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { fakeStore, tempDir } from './bantuan.js'

const NOW = '2026-01-02T04:00:00.000Z'

test('WB-260 parseBalance, V(G)=6: P1 zero, P2 empty, P3 positive, P4 negative, P5 bad positive, P6 bad negative', () => {
  assert.equal(parseBalance('0'), 0, 'P1')
  assert.equal(parseBalance('  '), 0, 'P2')
  assert.equal(parseBalance('1.500'), 1500, 'P3')
  assert.equal(parseBalance('-1.500'), -1500, 'P4')
  assert.equal(parseBalance('1,5'), null, 'P5')
  assert.equal(parseBalance('-1,5'), null, 'P6')
})

test('WB-261 budgetLevel, V(G)=3: P1 no level, P2 a level is reached, checked at 75, 90, and 100 with both sides of each', () => {
  const level = (spent, amount = 10000) => budgetLevel({ spent, amount })
  assert.equal(level(0), null, 'P1')
  assert.equal(level(7499), null, 'P1, just below 75%')
  assert.equal(level(7500), 75, 'P2, exactly 75%')
  assert.equal(level(8999), 75, 'P2, just below 90%')
  assert.equal(level(9000), 90, 'P3, exactly 90%')
  assert.equal(level(9999), 90, 'P3, just below 100%')
  assert.equal(level(10000), 100, 'P4, exactly the limit')
  assert.equal(level(25000), 100, 'P4, over the limit')
  // Hitungan bilangan bulat: 74,9999999% tidak terbulatkan menjadi 75%.
  assert.equal(level(749_999_999, 1_000_000_000), null)
})

test('WB-262 buildNotices, V(G)=6: P1 nothing, P2 budget below 75%, P3 budget at 75-99%, P4 budget at 100%, P5 waiting, P6 failed', () => {
  const budget = (spent) => ({ categoryId: 1, category: '[UJI] Makan', spent, amount: 10000 })
  const build = (over = {}) => buildNotices({ month: '2026-01', budgets: [], waiting: 0, failed: 0, ...over })
  assert.deepEqual(build(), [], 'P1')
  assert.deepEqual(build({ budgets: [budget(7000)] }), [], 'P2')

  const [p3] = build({ budgets: [budget(9100)] })
  assert.deepEqual([p3.key, p3.weight], ['budget:1:2026-01', 90], 'P3')
  assert.match(p3.text, /\[UJI\] Makan has used 90% of its budget for January 2026/)

  const [p4] = build({ budgets: [budget(10000)] })
  assert.equal(p4.weight, 100, 'P4')
  assert.match(p4.text, /has used its whole budget for January 2026/)

  // Kata tunggal dan jamak untuk Review dan email gagal.
  assert.match(build({ waiting: 1 })[0].text, /^1 transaction is waiting/, 'P5, one')
  assert.match(build({ waiting: 2 })[0].text, /^2 transactions are waiting/, 'P5, many')
  assert.match(build({ failed: 1 })[0].text, /^1 email could not be read/, 'P6, one')
  assert.match(build({ failed: 3 })[0].text, /^3 emails could not be read/, 'P6, many')
  assert.deepEqual(build({ budgets: [budget(9100)], waiting: 1, failed: 1 }).map((n) => n.key), ['budget:1:2026-01', 'review', 'failed'], 'order')
})

const provider = (over = {}) => ({ id: 1, name: '[UJI] Bank', domain: 'bank.test', acceptWords: '', rejectWords: '', active: true, ...over })

test('WB-263 classify, V(G)=7: P1 unknown domain, P2 inactive, P3 plain match, P4 reject word, P5 accept word missing, P6 accept word present, P7 subdomain', () => {
  const from = (domain) => `[UJI] Bank <info@${domain}>`
  assert.equal(classify(from('lain.test'), '[UJI] Transaksi', [provider()]), 'diabaikan', 'P1')
  assert.equal(classify(from('bank.test'), '[UJI] Transaksi', [provider({ active: false })]), 'diabaikan', 'P2')
  assert.equal(classify(from('bank.test'), null, [provider()]), 'baru', 'P3, also with no subject')
  assert.equal(classify(from('bank.test'), '[UJI] PROMO akhir tahun', [provider({ rejectWords: 'promo, undian' })]), 'diabaikan', 'P4')
  assert.equal(classify(from('bank.test'), '[UJI] Info saldo', [provider({ acceptWords: 'transaksi' })]), 'diabaikan', 'P5')
  assert.equal(classify(from('bank.test'), '[UJI] Transaksi berhasil', [provider({ acceptWords: 'transaksi, transfer' })]), 'baru', 'P6')
  assert.equal(classify(from('mail.bank.test'), '[UJI] Transaksi', [provider()]), 'baru', 'P7')
  // Yang domainnya paling panjang berlaku, apa pun urutan daftarnya.
  const both = [provider({ active: false }), provider({ id: 2, domain: 'mail.bank.test' })]
  assert.equal(classify(from('mail.bank.test'), '[UJI] x', both), 'baru')
  assert.equal(classify(from('mail.bank.test'), '[UJI] x', [...both].reverse()), 'baru')
  assert.equal(classify(from('bank.test'), '[UJI] x', both), 'diabaikan')
})

test('WB-264 updateAccount, V(G)=4: P1 unknown ID, P2 taken name, P3 same name, P4 rename moves the transactions', async () => {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  await store.addAccount('[UJI] Dompet', 1000, NOW)
  await store.addAccount('[UJI] Bank', 0, NOW)
  const tx = { occurredAt: NOW, amount: 500, direction: 'keluar', merchant: '[UJI] Toko', account: '[UJI] Dompet', categoryId: null, note: null, source: 'manual' }
  await store.addTransaction(tx, NOW)

  assert.equal(await store.updateAccount(99, '[UJI] Hantu', 0), false, 'P1')
  assert.equal(await store.updateAccount(1, '[uji] BANK', 0), false, 'P2, taken without case')

  assert.equal(await store.updateAccount(1, '[UJI] Dompet', 2000), true, 'P3')
  const [wallet] = await store.listAccounts()
  assert.deepEqual([wallet.name, wallet.openingBalance, wallet.count], ['[UJI] Bank', 0, 0], 'the other account is untouched')
  assert.deepEqual((await store.listAccounts()).map((a) => [a.name, a.openingBalance, a.count]), [['[UJI] Bank', 0, 0], ['[UJI] Dompet', 2000, 1]])

  assert.equal(await store.updateAccount(1, '[UJI] Dompet Baru', 2000), true, 'P4')
  assert.deepEqual((await store.listAccounts()).map((a) => [a.name, a.count]), [['[UJI] Bank', 0], ['[UJI] Dompet Baru', 1]], 'the transaction followed the rename')
})

test('WB-265 readDismissed, V(G)=7: P1 null, P2 empty, P3 valid object, P4 bad JSON, P5 not an object, P6 null, P7 array', (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  assert.deepEqual(readDismissed(null), {}, 'P1')
  assert.deepEqual(readDismissed(''), {}, 'P2')
  assert.deepEqual(readDismissed('{"a":3,"b":"x","c":0}'), { a: 3, c: 0 }, 'P3, only numbers are kept')
  assert.equal(logged.mock.callCount(), 0, 'valid input logs nothing')
  for (const [input, path] of [['{bad', 'P4'], ['5', 'P5'], ['null', 'P6'], ['[1]', 'P7']]) {
    assert.deepEqual(readDismissed(input), {}, path)
  }
  assert.equal(logged.mock.callCount(), 4, 'every unreadable value is logged')
})

test('WB-266 ingest, V(G)=15: eleven scenarios flip every decision both ways (P1 minimal, P2..P11 one change each)', async () => {
  const base = { messageId: ' <a@bank.test> ', from: ' [UJI] Bank <info@bank.test> ' }
  const save = async (over = {}, providers, receivedAt) => {
    const store = fakeStore()
    const outcome = await ingest(store, { ...base, ...over }, providers, receivedAt)
    return { outcome, row: store.rows[0], store }
  }

  const p1 = await save()
  assert.deepEqual([p1.outcome, p1.row.status, p1.row.size], ['baru', 'baru', 0], 'P1')
  assert.deepEqual([p1.row.messageId, p1.row.sender], ['<a@bank.test>', '[UJI] Bank <info@bank.test>'], 'P1 trims')
  assert.deepEqual([p1.row.text, p1.row.html, p1.row.headersJson, p1.row.envelopeSender, p1.row.subject], [null, null, null, null, null], 'P1 nulls')
  assert.ok(Math.abs(Date.parse(p1.row.receivedAt) - Date.now()) < 5000, 'P1 uses the time now')

  const p2 = await save({ text: '[UJI] isi' })
  assert.deepEqual([p2.row.text, p2.row.html, p2.row.size], ['[UJI] isi', null, 9], 'P2')
  const p3 = await save({ html: '<p>[UJI]</p>' })
  assert.deepEqual([p3.row.text, p3.row.html, p3.row.size], [null, '<p>[UJI]</p>', 12], 'P3')
  const p4 = await save({ text: 'x'.repeat(MAX_BODY_BYTES + 1) })
  assert.deepEqual([p4.row.text, p4.row.size], [null, MAX_BODY_BYTES + 1], 'P4, too big: not saved, size kept')

  const p5 = await save({ headers: { 'x-uji': '1' } })
  assert.equal(p5.row.headersJson, '{"x-uji":"1"}', 'P5')
  const p6 = await save({ headers: { 'x-uji': 'x'.repeat(100_001) } })
  assert.equal(p6.row.headersJson, null, 'P6, headers too large')

  assert.equal((await save({ envelopeFrom: ' bounce@bank.test ' })).row.envelopeSender, 'bounce@bank.test', 'P7')
  assert.equal((await save({ subject: ' [UJI] Subjek ' })).row.subject, '[UJI] Subjek', 'P8')
  assert.equal((await save({ subject: '[UJI] Promo' }, [provider({ rejectWords: 'promo' })])).row.status, 'diabaikan', 'P9')
  assert.equal((await save({}, undefined, '2026-01-01T00:00:00.000Z')).row.receivedAt, '2026-01-01T00:00:00.000Z', 'P10')

  const store = fakeStore()
  assert.equal(await ingest(store, base), 'baru')
  assert.equal(await ingest(store, base), 'ganda', 'P11')
  assert.equal(store.rows.length, 1)
})

test('WB-267 budget spending counts only confirmed, undeleted expenses of its category in its month (AG-02)', async () => {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  await store.addCategory('[UJI] Makan')
  await store.addCategory('[UJI] Parkir')
  const [food, parking] = await store.listCategories()
  await store.addBudget(food.id, 100000, NOW)
  const tx = (over = {}) => ({
    occurredAt: '2026-01-10T03:00:00.000Z', amount: 1000, direction: 'keluar', merchant: '[UJI] Warung',
    account: null, categoryId: food.id, note: null, source: 'manual', ...over,
  })
  await store.addTransaction(tx(), NOW)
  await store.addTransaction(tx({ amount: 2000 }), NOW)
  // Yang berikut tidak boleh ikut terhitung.
  await store.addTransaction(tx({ amount: 5000, direction: 'masuk' }), NOW)
  await store.addTransaction(tx({ amount: 6000, status: 'perlu_ditinjau' }), NOW)
  await store.addTransaction(tx({ amount: 7000, categoryId: parking.id }), NOW)
  await store.addTransaction(tx({ amount: 8000, occurredAt: '2025-12-31T16:59:59.000Z' }), NOW)
  await store.addTransaction(tx({ amount: 9000, occurredAt: '2026-01-31T17:00:00.000Z' }), NOW)
  const gone = await store.addTransaction(tx({ amount: 10000 }), NOW)
  await store.setTransactionDeleted(gone, NOW)

  // Januari WIB: dari 31 Desember 17:00 UTC sampai 31 Januari 17:00 UTC.
  const [budget] = await store.listBudgets('2025-12-31T17:00:00.000Z', '2026-01-31T17:00:00.000Z')
  assert.equal(budget.spent, 3000)
  assert.equal(budget.amount, 100000)
})

test('WB-268 the budget status line, with a fixed clock: per-day amount, the last day, nothing left, and over (AG-11, AG-12)', async (t) => {
  const { createApp } = await import('../dist/app.js')
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  await store.addCategory('[UJI] Makan')
  await store.addCategory('[UJI] Parkir')
  await store.addCategory('[UJI] Bensin')
  const [fuel, food, parking] = await store.listCategories()
  for (const category of [fuel, food, parking]) await store.addBudget(category.id, 100000, NOW)
  const spend = (category, amount) =>
    store.addTransaction(
      { occurredAt: '2026-01-05T03:00:00.000Z', amount, direction: 'keluar', merchant: '[UJI] Toko', account: null, categoryId: category.id, note: null, source: 'manual' },
      NOW,
    )
  await spend(food, 40000)
  await spend(parking, 100000)
  await spend(fuel, 105000)
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'] }))
  const statusLines = async () => {
    const html = await (await app.request('http://localhost/budgets')).text()
    return [...html.matchAll(/<span class="status-anggaran[^"]*">([^<]*)<\/span>/g)].map((m) => m[1])
  }

  // 10 Januari WIB: 22 hari tersisa termasuk hari ini. 60.000 / 22 dibulatkan ke bawah.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-01-10T03:00:00.000Z') })
  assert.deepEqual(await statusLines(), ['Over by Rp5.000.', 'Rp60.000 left, about Rp2.727 a day for the 22 days left.', 'Nothing left this month.'])
  // 31 Januari WIB: hari terakhir.
  t.mock.timers.reset()
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-01-31T05:00:00.000Z') })
  assert.deepEqual(await statusLines(), ['Over by Rp5.000.', 'Rp60.000 left, about Rp60.000 a day for the last day.', 'Nothing left this month.'])
  t.mock.timers.reset()
})
