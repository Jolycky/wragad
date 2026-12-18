// White box: aturan penyedia, layar Sumber, dan layar Pengaturan.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { ingest } from '../dist/ingest.js'
import { classify, DEFAULT_PROVIDERS, loadProviders, readProviderForm, senderDomain } from '../dist/providers.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'

function setup() {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'] }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, fields = {}) =>
    app.request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: ORIGIN },
      body: new URLSearchParams(fields).toString(),
    })
  return { store, get, post }
}

// Penyedia uji. Domainnya memakai akhiran .test yang tidak pernah dipakai sungguhan.
const provider = (over = {}) => ({ id: 1, name: '[UJI] Bank', domain: 'bank.test', acceptWords: '', rejectWords: '', active: true, ...over })
const clashAgain = async (post) => (await post('/settings/categories/2', { nama: '[uji] A' })).text()
const pform = (over = {}) => ({ nama: '[UJI] Bank', domain: 'bank.test', kata_terima: '', kata_tolak: '', aktif: 'ya', ...over })

test('WB-130 senderDomain takes the domain from plain and named addresses', () => {
  assert.equal(senderDomain('a@bank.test'), 'bank.test')
  assert.equal(senderDomain('Nama Bank <Info@Mail.Bank.TEST>'), 'mail.bank.test')
  assert.equal(senderDomain('"a@palsu.test" <b@bank.test>'), 'bank.test')
  assert.equal(senderDomain('bank.test'), 'bank.test')
})

test('WB-131 classify: the same domain and its subdomains are accepted, look-alike domains are not', () => {
  const list = [provider()]
  assert.equal(classify('a@bank.test', 'x', list), 'baru')
  assert.equal(classify('a@mail.bank.test', 'x', list), 'baru')
  assert.equal(classify('a@bukanbank.test', 'x', list), 'diabaikan')
  assert.equal(classify('a@bank.test.jahat.example', 'x', list), 'diabaikan')
  assert.equal(classify('a@lain.test', 'x', list), 'diabaikan')
  assert.equal(classify('a@bank.test', 'x', []), 'diabaikan')
  // Aturan yang lebih khusus menang, apa pun urutannya di daftar.
  const specific = [provider(), provider({ id: 2, domain: 'mail.bank.test', active: false })]
  assert.equal(classify('a@mail.bank.test', 'x', specific), 'diabaikan')
  assert.equal(classify('a@mail.bank.test', 'x', [...specific].reverse()), 'diabaikan')
  assert.equal(classify('a@bank.test', 'x', specific), 'baru')
})

test('WB-132 classify: an off provider is ignored, reject words win, accept words are required if set', () => {
  assert.equal(classify('a@bank.test', 'x', [provider({ active: false })]), 'diabaikan')
  const rules = [provider({ acceptWords: 'Transfer, Pembayaran', rejectWords: 'tidak berhasil' })]
  assert.equal(classify('a@bank.test', 'TRANSFER masuk', rules), 'baru')
  assert.equal(classify('a@bank.test', 'Promo akhir tahun', rules), 'diabaikan')
  assert.equal(classify('a@bank.test', 'Transfer Tidak Berhasil', rules), 'diabaikan')
  assert.equal(classify('a@bank.test', null, rules), 'diabaikan')
  assert.equal(classify('a@bank.test', null, [provider()]), 'baru')
})

test('WB-133 provider form: a full address is cut to its domain, wrong input gets a message', () => {
  const ok = readProviderForm(pform({ domain: ' Info@Mail.Bank.TEST ', aktif: '' }))
  assert.deepEqual(ok.fields, { name: '[UJI] Bank', domain: 'mail.bank.test', acceptWords: '', rejectWords: '', active: false })
  for (const domain of ['', 'bank', 'bank .test', 'bank.test/x', '-', 'a@', '-bank.test', 'bank-.test', 'bank.-test']) {
    assert.ok(readProviderForm(pform({ domain })).errors.domain, domain)
  }
  const bad = readProviderForm({ nama: '', domain: 'bank.test', kata_terima: 'k'.repeat(301), kata_tolak: 'k'.repeat(301) })
  assert.deepEqual(Object.keys(bad.errors).sort(), ['kata_terima', 'kata_tolak', 'nama'])
  assert.equal(bad.fields, null)
})

test('WB-134 defaults are installed only once: providers the user changed are not overwritten', async () => {
  const { store } = setup()
  const first = await loadProviders(store)
  assert.equal(first.length, DEFAULT_PROVIDERS.length)
  assert.equal(first.find((p) => p.domain === 'shopee.com').active, false)
  const sea = first.find((p) => p.domain === 'seabank.co.id')
  await store.updateProvider(sea.id, { name: 'Diubah', domain: 'diubah.test', acceptWords: '', rejectWords: '', active: false })
  const second = await loadProviders(store)
  assert.equal(second.length, DEFAULT_PROVIDERS.length)
  assert.equal(second.some((p) => p.domain === 'seabank.co.id'), false)
})

test('WB-135 provider storage: domains are unique when adding and editing, active comes back as a boolean', async () => {
  const { store } = setup()
  const fields = { name: '[UJI] A', domain: 'a.test', acceptWords: 'x', rejectWords: 'y', active: true }
  assert.equal(await store.addProvider(fields), true)
  assert.equal(await store.addProvider(fields), false)
  await store.addProvider({ ...fields, domain: 'b.test' })
  const [a, b] = await store.listProviders()
  assert.deepEqual({ ...a }, { id: a.id, ...fields })
  assert.equal(await store.updateProvider(b.id, { ...fields, domain: 'a.test' }), false)
  assert.equal(await store.updateProvider(b.id, { ...fields, domain: 'b.test', active: false }), true)
  assert.equal((await store.getProvider(b.id)).active, false)
  assert.equal(await store.getProvider(999), null)
  await assert.rejects(store.addProvider({ ...fields, domain: 'Besar.test' }), 'the domain must be lowercase')
})

test('WB-136 settings and category storage: values are overwritten, updating rejects duplicate names and saves icon and colour (KT-01)', async () => {
  const { store } = setup()
  assert.equal(await store.getSetting('nama'), null)
  await store.setSetting('nama', 'a')
  await store.setSetting('nama', 'b')
  assert.equal(await store.getSetting('nama'), 'b')
  await store.addCategory('[UJI] A')
  await store.addCategory('[UJI] B')
  const [a, b] = await store.listCategories()
  const look = { icon: 'coffee', color: 3 }
  assert.deepEqual([b.icon, b.color], [null, null], 'a new category has no icon or colour yet')
  assert.equal(await store.updateCategory(b.id, { name: '[UJI] A', ...look }), false)
  assert.equal(await store.updateCategory(b.id, { name: '[UJI] C', ...look }), true)
  assert.equal(await store.updateCategory(999, { name: 'x', ...look }), false)
  assert.deepEqual(
    (await store.listCategories()).map((k) => ({ ...k })),
    [{ id: a.id, name: '[UJI] A', icon: null, color: null }, { id: b.id, name: '[UJI] C', icon: 'coffee', color: 3 }],
  )
  assert.equal(a.name, '[UJI] A')
})

test('WB-137 ingest sets the status by the rules, and without rules everything is baru', async () => {
  const { store } = setup()
  const mail = (id, from) => ({ messageId: id, from, subject: '[UJI]' })
  await ingest(store, mail('1', 'a@bank.test'), [provider()])
  await ingest(store, mail('2', 'a@lain.test'), [provider()])
  await ingest(store, mail('3', 'a@lain.test'))
  const byId = Object.fromEntries((await store.listEmails()).map((e) => [e.messageId, e.status]))
  assert.deepEqual(byId, { 1: 'baru', 2: 'diabaikan', 3: 'baru' })
  const stats = Object.fromEntries((await store.emailStats()).map((s) => [s.status, s.count]))
  assert.deepEqual(stats, { baru: 2, diabaikan: 1 })
})

test('WB-140 Sources screen: explains the rules, lists the default providers, and is honest when no email has arrived', async () => {
  const html = await (await setup().get('/sources')).text()
  assert.match(html, /<h1>Email sources<\/h1>/)
  assert.match(html, /still saved, only marked\s+Ignored, except that bodies over 1 MB are not kept\./)
  assert.match(html, /<div class="kosong"><h3>No emails have arrived yet<\/h3><p>\s*In Docker, emails arrive through the Gmail puller or the webhook/)
  assert.equal(html.match(/href="\/sources\/\d+"/g).length, DEFAULT_PROVIDERS.length)
  assert.match(html, /<span class="subjek">Mandiri \(Livin\)<\/span><span class="pengirim">bankmandiri\.co\.id · rejects subjects containing: Tidak Berhasil<\/span>/)
  assert.match(html, /<span class="subjek">GoPay<\/span>.*?<span class="lencana">Off<\/span>/s)
  assert.doesNotMatch(html, /Restore/)
})

test('WB-141 the Sources screen counts emails per status once some have arrived', async () => {
  const { store, get } = setup()
  await ingest(store, { messageId: '1', from: 'a@seabank.co.id', subject: '[UJI]' }, await loadProviders(store))
  await ingest(store, { messageId: '2', from: 'a@lain.test', subject: '[UJI]' }, await loadProviders(store))
  const html = await (await get('/sources')).text()
  const rows = [...html.matchAll(/<tr><td>([^<]+)<\/td><td class="kanan">(\d+)<\/td>/g)].map((m) => [m[1], m[2]]).sort()
  assert.deepEqual(rows, [['Ignored', '1'], ['Not processed', '1']])
  assert.equal(html.match(/<td class="kanan lentur">\d{1,2} \S+ \d{4}, \d{2}:\d{2} WIB<\/td>/g).length, 2, 'when the last one arrived')
})

test('WB-142 adding a provider: saved, shown in the list, and a duplicate domain is rejected with a message on its field', async () => {
  const { get, post } = setup()
  await get('/sources')
  const res = await post('/sources', pform({ kata_terima: 'Transfer' }))
  assert.equal(res.headers.get('location'), '/sources?saved')
  const html = await (await get('/sources?saved')).text()
  assert.match(html, /role="status"><p>Saved\.<\/p>/)
  assert.match(html, /\[UJI\] Bank<\/span><span class="pengirim">bank\.test · only subjects containing: Transfer</)
  const twin = await post('/sources', pform())
  assert.equal(twin.status, 400)
  assert.match(await twin.text(), /id="f-domain-salah">Fix this: Another provider already uses this domain\./)
  const bad = await post('/sources', pform({ domain: 'bukan domain' }))
  assert.equal(bad.status, 400)
  assert.match(await bad.text(), /value="\[UJI\] Bank"/)
})

test('WB-143 editing a provider: the form is filled, an unchecked box turns it off, unknown IDs get a 404', async () => {
  const { get, post, store } = setup()
  const sea = (await loadProviders(store)).find((p) => p.domain === 'seabank.co.id')
  const html = await (await get(`/sources/${sea.id}`)).text()
  assert.match(html, /<h1>Edit provider<\/h1>/)
  assert.match(html, /value="seabank\.co\.id"/)
  assert.match(html, /name="aktif" value="ya" checked/)
  const { aktif, ...off } = pform({ nama: 'SeaBank', domain: 'seabank.co.id' })
  assert.equal((await post(`/sources/${sea.id}`, off)).status, 303)
  assert.equal((await store.getProvider(sea.id)).active, false)
  for (const id of ['999', 'abc', '0']) {
    assert.equal((await get(`/sources/${id}`)).status, 404, id)
    assert.equal((await post(`/sources/${id}`, pform())).status, 404, id)
  }
})

test('WB-144 missing default providers can be restored without touching the others', async () => {
  const { get, post, store } = setup()
  const sea = (await loadProviders(store)).find((p) => p.domain === 'seabank.co.id')
  await store.updateProvider(sea.id, { name: '[UJI] Diubah', domain: 'diubah.test', acceptWords: '', rejectWords: '', active: true })
  assert.match(await (await get('/sources')).text(), /Restore 1 default provider/)
  assert.equal((await post('/sources/defaults')).headers.get('location'), '/sources?defaults')
  const domains = (await store.listProviders()).map((p) => p.domain)
  assert.ok(domains.includes('seabank.co.id') && domains.includes('diubah.test'))
  assert.equal(domains.length, DEFAULT_PROVIDERS.length + 1)
})

test('WB-145 the webhook uses the saved provider rules', async () => {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'] }))
  const send = (body) =>
    app.request(`${ORIGIN}/webhooks/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer s' },
      body: JSON.stringify(body),
    })
  assert.equal((await send({ messageId: '1', from: 'a@jago.com', subject: '[UJI]' })).status, 200)
  await send({ messageId: '2', from: 'a@lain.test', subject: '[UJI]' })
  await send({ messageId: '3', from: 'a@bankmandiri.co.id', subject: '[UJI] Transfer Tidak Berhasil' })
  const byId = Object.fromEntries((await store.listEmails()).map((e) => [e.messageId, e.status]))
  assert.deepEqual(byId, { 1: 'baru', 2: 'diabaikan', 3: 'diabaikan' })
})

test('WB-150 empty Settings screen: name, empty category state, and a note about secrets', async () => {
  const html = await (await setup().get('/settings')).text()
  assert.match(html, /<h1>Settings<\/h1>/)
  assert.match(html, /<label for="f-nama">Name<\/label>/)
  assert.match(html, /<div class="kosong"><h3>No categories yet<\/h3><p>\s*Once you have some, the transaction form lets you pick a category/)
  assert.match(html, /are not stored in the database and cannot be changed from the web pages/)
})

test('WB-151 display name: saved, shown on the overview, can be cleared again, too long is rejected', async () => {
  const { get, post } = setup()
  assert.equal((await post('/settings/name', { nama: ' [UJI] Pemilik ' })).headers.get('location'), '/settings?saved')
  assert.match(await (await get('/settings')).text(), /value="\[UJI\] Pemilik"/)
  assert.match(await (await get('/?month=2026-01')).text(), /<p class="ringkas">Financial records for \[UJI\] Pemilik\.<\/p>/)
  await post('/settings/name', { nama: '' })
  assert.doesNotMatch(await (await get('/?month=2026-01')).text(), /Financial records for/)
  assert.equal((await post('/settings/name', { nama: 'n'.repeat(61) })).status, 400)
})

test('WB-152 categories: add, duplicates rejected with a message, rename keeps icon and colour, empty name rejected, unknown ID 404', async () => {
  const { get, post, store } = setup()
  assert.equal((await post('/settings/categories', { nama: '[UJI] A' })).status, 303)
  const twin = await post('/settings/categories', { nama: '[UJI] A' })
  assert.equal(twin.status, 400)
  assert.match(await twin.text(), /id="f-kategori-salah">Fix this: A category with that name already exists\./)
  assert.equal((await post('/settings/categories', { nama: ' ' })).status, 400)
  await post('/settings/categories', { nama: '[UJI] B' })
  // Kategori 2 diberi ikon dan warna, lalu namanya saja yang diganti: keduanya tetap (KT-03).
  assert.equal((await post('/settings/categories/2', { nama: '[UJI] B', ikon: 'gift', warna: '5' })).status, 303)
  assert.equal((await post('/settings/categories/2', { nama: '[UJI] C' })).status, 303)
  // Kategori 1 diganti namanya tanpa pernah memilih: ikon dan warna tetap kosong, bukan bawaan tampilan.
  assert.equal((await post('/settings/categories/1', { nama: '[UJI] A' })).status, 303)
  assert.deepEqual(
    (await store.listCategories()).map((k) => [k.name, k.icon, k.color]),
    [['[UJI] A', null, null], ['[UJI] C', 'gift', 5]],
  )
  const clash = await post('/settings/categories/2', { nama: '[UJI] A' })
  assert.equal(clash.status, 400)
  assert.match(await clash.text(), /id="f-nama-salah">Fix this: Another category already uses that name\./)
  const html = await (await get('/settings')).text()
  assert.match(html, /<span class="subjek">\[UJI\] C<\/span><a href="\/settings\/categories\/2">Edit<span class="sr"> \[UJI\] C<\/span><\/a>/)
  assert.match(html, /Categories cannot be deleted yet/)
  assert.equal((await post('/settings/categories/999', { nama: 'x' })).status, 404)
  assert.equal((await post('/settings/categories', { nama: '[uji] a' })).status, 400, 'a difference only in letter case is still a duplicate')
  assert.match(await clashAgain(post), /value="\[uji\] A"/, 'the rejected input stays in its field')
})

test('WB-154 category edit page: icon and colour choices with labels, saved, wrong values rejected (KT-02, KT-03, KT-10, KT-11, KT-12)', async () => {
  const { get, post } = setup()
  await post('/settings/categories', { nama: '[UJI] Kopi' })
  // Belum pernah dipilih: ikon label dan warna dari nomor kategori (1 untuk kategori pertama).
  const list = await (await get('/settings')).text()
  assert.match(list, /<span class="chip k1" aria-hidden="true">.*?<span class="subjek">\[UJI\] Kopi<\/span><a href="\/settings\/categories\/1">Edit/s)
  const page = await (await get('/settings/categories/1')).text()
  assert.match(page, /<h1>Edit category<\/h1>/)
  assert.match(page, /<input type="radio" name="ikon" value="tag" checked=""\/>/)
  assert.match(page, /<input type="radio" name="warna" value="1" checked=""\/>/)
  assert.equal((page.match(/name="ikon"/g) ?? []).length, 17)
  assert.match(page, /<label><input type="radio" name="ikon" value="coffee"\/><svg[^>]*>.*?<\/svg>Coffee<\/label>/s)
  // Tiap pilihan punya label teks yang terlihat (KT-11).
  for (const [field, n] of [['ikon', 17], ['warna', 7]]) {
    const labels = [...page.matchAll(new RegExp(`<label><input type="radio" name="${field}"[^>]*/>(.*?)</label>`, 'gs'))]
    assert.equal(labels.filter((m) => m[1].replace(/<svg.*?<\/svg>|<span.*?<\/span>/gs, '').trim()).length, n, field)
  }
  assert.match(page, /<label><input type="radio" name="warna" value="3"\/><span class="chip k3"[^>]*>.*?<\/span>Yellow<\/label>/s)

  assert.equal((await post('/settings/categories/1', { nama: '[UJI] Kopi', ikon: 'coffee', warna: '3' })).status, 303)
  assert.match(await (await get('/settings')).text(), /<span class="chip k3" aria-hidden="true"><svg class="ikon"[^>]*><path d="M4 9h12/)

  const wrong = await post('/settings/categories/1', { nama: '[UJI] Kopi', ikon: 'roket', warna: '8' })
  assert.equal(wrong.status, 400)
  const text = await wrong.text()
  assert.match(text, /Not saved\. 2 fields need fixing\./)
  assert.match(text, /id="f-ikon-salah">\s*Fix this: Pick one of the icons below\./)
  assert.match(text, /id="f-warna-salah">\s*Fix this: Pick one of the colours below\./)
  assert.equal((await get('/settings/categories/99')).status, 404)
  // Nilai yang ditolak tidak tersimpan.
  const kept = await (await get('/settings/categories/1')).text()
  assert.match(kept, /value="coffee" checked=""/)
  assert.match(kept, /name="warna" value="3" checked=""/)
  // Angka dalam bentuk lain tetap ditolak (KT-03).
  assert.equal((await post('/settings/categories/1', { nama: '[UJI] Kopi', ikon: 'coffee', warna: '0x3' })).status, 400)
  // Simpan nama saja: ikon dan warna yang tersimpan tidak berubah.
  assert.equal((await post('/settings/categories/1', { nama: '[UJI] Kopi hitam' })).status, 303)
  assert.match(await (await get('/settings/categories/1')).text(), /value="coffee" checked=""[\s\S]*name="warna" value="3" checked=""/)
})

test('WB-153 Sources and Settings form input is shown as text, not tags', async () => {
  const { get, post } = setup()
  assert.equal((await post('/sources', pform({ nama: '<script>alert(1)</script>', kata_tolak: '<b>x</b>' }))).status, 303)
  assert.equal((await post('/settings/name', { nama: '<img src=x onerror=alert(1)>' })).status, 303)
  assert.equal((await post('/settings/categories', { nama: '<i>k</i>' })).status, 303)
  for (const path of ['/sources', '/settings', '/']) {
    assert.doesNotMatch(await (await get(path)).text(), /<script>alert|<img src=x|<b>x<\/b>|<i>k<\/i>/, path)
  }
})
