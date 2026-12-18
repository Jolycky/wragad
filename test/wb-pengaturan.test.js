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
const clashAgain = async (post) => (await post('/pengaturan/kategori/2', { nama: '[uji] A' })).text()
const pform = (over = {}) => ({ nama: '[UJI] Bank', domain: 'bank.test', kata_terima: '', kata_tolak: '', aktif: 'ya', ...over })

test('WB-130 senderDomain mengambil domain dari alamat polos maupun yang bernama', () => {
  assert.equal(senderDomain('a@bank.test'), 'bank.test')
  assert.equal(senderDomain('Nama Bank <Info@Mail.Bank.TEST>'), 'mail.bank.test')
  assert.equal(senderDomain('"a@palsu.test" <b@bank.test>'), 'bank.test')
  assert.equal(senderDomain('bank.test'), 'bank.test')
})

test('WB-131 classify: domain yang sama dan subdomainnya diterima, domain yang hanya mirip tidak', () => {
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

test('WB-132 classify: penyedia mati diabaikan, kata tolak menang, kata terima wajib ada kalau diisi', () => {
  assert.equal(classify('a@bank.test', 'x', [provider({ active: false })]), 'diabaikan')
  const rules = [provider({ acceptWords: 'Transfer, Pembayaran', rejectWords: 'tidak berhasil' })]
  assert.equal(classify('a@bank.test', 'TRANSFER masuk', rules), 'baru')
  assert.equal(classify('a@bank.test', 'Promo akhir tahun', rules), 'diabaikan')
  assert.equal(classify('a@bank.test', 'Transfer Tidak Berhasil', rules), 'diabaikan')
  assert.equal(classify('a@bank.test', null, rules), 'diabaikan')
  assert.equal(classify('a@bank.test', null, [provider()]), 'baru')
})

test('WB-133 formulir penyedia: alamat lengkap dipotong jadi domain, isian salah diberi pesan', () => {
  const ok = readProviderForm(pform({ domain: ' Info@Mail.Bank.TEST ', aktif: '' }))
  assert.deepEqual(ok.fields, { name: '[UJI] Bank', domain: 'mail.bank.test', acceptWords: '', rejectWords: '', active: false })
  for (const domain of ['', 'bank', 'bank .test', 'bank.test/x', '-', 'a@', '-bank.test', 'bank-.test', 'bank.-test']) {
    assert.ok(readProviderForm(pform({ domain })).errors.domain, domain)
  }
  const bad = readProviderForm({ nama: '', domain: 'bank.test', kata_terima: 'k'.repeat(301), kata_tolak: 'k'.repeat(301) })
  assert.deepEqual(Object.keys(bad.errors).sort(), ['kata_terima', 'kata_tolak', 'nama'])
  assert.equal(bad.fields, null)
})

test('WB-134 bawaan dipasang sekali saja: penyedia yang diubah pemakai tidak ditimpa lagi', async () => {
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

test('WB-135 penyimpanan penyedia: domain unik saat menambah maupun mengubah, aktif kembali sebagai boolean', async () => {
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
  await assert.rejects(store.addProvider({ ...fields, domain: 'Besar.test' }), 'domain harus huruf kecil')
})

test('WB-136 penyimpanan pengaturan dan kategori: nilai ditimpa, ganti nama menolak nama kembar', async () => {
  const { store } = setup()
  assert.equal(await store.getSetting('nama'), null)
  await store.setSetting('nama', 'a')
  await store.setSetting('nama', 'b')
  assert.equal(await store.getSetting('nama'), 'b')
  await store.addCategory('[UJI] A')
  await store.addCategory('[UJI] B')
  const [a, b] = await store.listCategories()
  assert.equal(await store.renameCategory(b.id, '[UJI] A'), false)
  assert.equal(await store.renameCategory(b.id, '[UJI] C'), true)
  assert.equal(await store.renameCategory(999, 'x'), false)
  assert.deepEqual((await store.listCategories()).map((k) => k.name), ['[UJI] A', '[UJI] C'])
  assert.equal(a.name, '[UJI] A')
})

test('WB-137 ingest memberi status menurut aturan, dan tanpa aturan semuanya baru', async () => {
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

test('WB-140 layar Sumber: menjelaskan aturannya, memuat penyedia bawaan, dan jujur bahwa penarik Gmail belum ada', async () => {
  const html = await (await setup().get('/sumber')).text()
  assert.match(html, /<h1>Sumber email<\/h1>/)
  assert.match(html, /tetap\s+disimpan utuh, hanya ditandai Diabaikan\./)
  assert.match(html, /<div class="kosong"><h3>Belum ada email yang masuk<\/h3><p>\s*Di Docker, email masuk lewat penarik Gmail atau pintu webhook/)
  assert.equal(html.match(/href="\/sumber\/\d+"/g).length, DEFAULT_PROVIDERS.length)
  assert.match(html, /<span class="subjek">Mandiri \(Livin\)<\/span><span class="pengirim">bankmandiri\.co\.id · menolak subjek berisi: Tidak Berhasil<\/span>/)
  assert.match(html, /<span class="subjek">GoPay<\/span>.*?<span class="lencana">Mati<\/span>/s)
  assert.doesNotMatch(html, /Pasang lagi/)
})

test('WB-141 layar Sumber menghitung email per status setelah ada yang masuk', async () => {
  const { store, get } = setup()
  await ingest(store, { messageId: '1', from: 'a@seabank.co.id', subject: '[UJI]' }, await loadProviders(store))
  await ingest(store, { messageId: '2', from: 'a@lain.test', subject: '[UJI]' }, await loadProviders(store))
  const html = await (await get('/sumber')).text()
  const rows = [...html.matchAll(/<tr><td>([^<]+)<\/td><td class="kanan">(\d+)<\/td>/g)].map((m) => [m[1], m[2]]).sort()
  assert.deepEqual(rows, [['Belum diproses', '1'], ['Diabaikan', '1']])
  assert.equal(html.match(/<td class="kanan lentur">\d{1,2} \S+ \d{4}, \d{2}\.\d{2} WIB<\/td>/g).length, 2, 'kapan terakhir masuk')
})

test('WB-142 menambah penyedia: tersimpan, muncul di daftar, dan domain kembar ditolak dengan pesan di kolomnya', async () => {
  const { get, post } = setup()
  await get('/sumber')
  const res = await post('/sumber', pform({ kata_terima: 'Transfer' }))
  assert.equal(res.headers.get('location'), '/sumber?tersimpan')
  const html = await (await get('/sumber?tersimpan')).text()
  assert.match(html, /role="status"><p>Tersimpan\.<\/p>/)
  assert.match(html, /\[UJI\] Bank<\/span><span class="pengirim">bank\.test · hanya subjek berisi: Transfer</)
  const twin = await post('/sumber', pform())
  assert.equal(twin.status, 400)
  assert.match(await twin.text(), /id="f-domain-salah">Perlu diperbaiki: Domain ini sudah dipakai penyedia lain\./)
  const bad = await post('/sumber', pform({ domain: 'bukan domain' }))
  assert.equal(bad.status, 400)
  assert.match(await bad.text(), /value="\[UJI\] Bank"/)
})

test('WB-143 mengubah penyedia: formulir terisi, centang yang dikosongkan mematikan, nomor asing dijawab 404', async () => {
  const { get, post, store } = setup()
  const sea = (await loadProviders(store)).find((p) => p.domain === 'seabank.co.id')
  const html = await (await get(`/sumber/${sea.id}`)).text()
  assert.match(html, /<h1>Ubah penyedia<\/h1>/)
  assert.match(html, /value="seabank\.co\.id"/)
  assert.match(html, /name="aktif" value="ya" checked/)
  const { aktif, ...off } = pform({ nama: 'SeaBank', domain: 'seabank.co.id' })
  assert.equal((await post(`/sumber/${sea.id}`, off)).status, 303)
  assert.equal((await store.getProvider(sea.id)).active, false)
  for (const id of ['999', 'abc', '0']) {
    assert.equal((await get(`/sumber/${id}`)).status, 404, id)
    assert.equal((await post(`/sumber/${id}`, pform())).status, 404, id)
  }
})

test('WB-144 penyedia bawaan yang hilang bisa dipasang lagi tanpa menyentuh yang lain', async () => {
  const { get, post, store } = setup()
  const sea = (await loadProviders(store)).find((p) => p.domain === 'seabank.co.id')
  await store.updateProvider(sea.id, { name: '[UJI] Diubah', domain: 'diubah.test', acceptWords: '', rejectWords: '', active: true })
  assert.match(await (await get('/sumber')).text(), /Pasang lagi 1 penyedia bawaan/)
  assert.equal((await post('/sumber/bawaan')).headers.get('location'), '/sumber?bawaan')
  const domains = (await store.listProviders()).map((p) => p.domain)
  assert.ok(domains.includes('seabank.co.id') && domains.includes('diubah.test'))
  assert.equal(domains.length, DEFAULT_PROVIDERS.length + 1)
})

test('WB-145 webhook memakai aturan penyedia yang tersimpan', async () => {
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

test('WB-150 layar Pengaturan kosong: nama, keadaan kosong kategori, dan penjelasan soal rahasia', async () => {
  const html = await (await setup().get('/pengaturan')).text()
  assert.match(html, /<h1>Pengaturan<\/h1>/)
  assert.match(html, /<label for="f-nama">Nama<\/label>/)
  assert.match(html, /<div class="kosong"><h3>Belum ada kategori<\/h3><p>\s*Setelah ada, pilihan kategori muncul di formulir transaksi/)
  assert.match(html, /tidak disimpan di database dan tidak bisa diubah dari halaman web/)
})

test('WB-151 nama tampilan: tersimpan, tampil di ringkasan bulan, boleh dikosongkan lagi, terlalu panjang ditolak', async () => {
  const { get, post } = setup()
  assert.equal((await post('/pengaturan/nama', { nama: ' [UJI] Pemilik ' })).headers.get('location'), '/pengaturan?tersimpan')
  assert.match(await (await get('/pengaturan')).text(), /value="\[UJI\] Pemilik"/)
  assert.match(await (await get('/bulan?bulan=2026-01')).text(), /<p class="ringkas">Catatan keuangan \[UJI\] Pemilik\.<\/p>/)
  await post('/pengaturan/nama', { nama: '' })
  assert.doesNotMatch(await (await get('/bulan?bulan=2026-01')).text(), /Catatan keuangan/)
  assert.equal((await post('/pengaturan/nama', { nama: 'n'.repeat(61) })).status, 400)
})

test('WB-152 kategori: tambah, kembar ditolak dengan pesan, ganti nama, nama kosong ditolak, nomor asing 404', async () => {
  const { get, post } = setup()
  assert.equal((await post('/pengaturan/kategori', { nama: '[UJI] A' })).status, 303)
  const twin = await post('/pengaturan/kategori', { nama: '[UJI] A' })
  assert.equal(twin.status, 400)
  assert.match(await twin.text(), /id="f-kategori-salah">Perlu diperbaiki: Kategori dengan nama itu sudah ada\./)
  assert.equal((await post('/pengaturan/kategori', { nama: ' ' })).status, 400)
  await post('/pengaturan/kategori', { nama: '[UJI] B' })
  assert.equal((await post('/pengaturan/kategori/2', { nama: '[UJI] C' })).status, 303)
  const clash = await post('/pengaturan/kategori/2', { nama: '[UJI] A' })
  assert.equal(clash.status, 400)
  assert.match(await clash.text(), /id="f-nama-2-salah">Perlu diperbaiki: Nama itu sudah dipakai kategori lain\./)
  const html = await (await get('/pengaturan')).text()
  assert.match(html, /<label for="f-nama-2">Nama kategori \[UJI\] C<\/label>/)
  assert.match(html, /Kategori belum bisa dihapus/)
  assert.equal((await post('/pengaturan/kategori/999', { nama: 'x' })).status, 404)
  assert.equal((await post('/pengaturan/kategori', { nama: '[uji] a' })).status, 400, 'beda huruf besar kecil saja tetap kembar')
  assert.match(await clashAgain(post), /value="\[uji\] A"/, 'ketikan yang ditolak tetap ada di isiannya')
})

test('WB-153 isi formulir Sumber dan Pengaturan ditampilkan sebagai huruf, bukan tag', async () => {
  const { get, post } = setup()
  assert.equal((await post('/sumber', pform({ nama: '<script>alert(1)</script>', kata_tolak: '<b>x</b>' }))).status, 303)
  assert.equal((await post('/pengaturan/nama', { nama: '<img src=x onerror=alert(1)>' })).status, 303)
  assert.equal((await post('/pengaturan/kategori', { nama: '<i>k</i>' })).status, 303)
  for (const path of ['/sumber', '/pengaturan', '/bulan']) {
    assert.doesNotMatch(await (await get(path)).text(), /<script>alert|<img src=x|<b>x<\/b>|<i>k<\/i>/, path)
  }
})
