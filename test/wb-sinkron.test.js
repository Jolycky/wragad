// White box: penarik email (src/sync.ts) dengan sesi surat tiruan, tombol tarik di halaman Email masuk,
// dan sesi IMAP (src/imap.ts) dengan klien tiruan. Jawaban server surat yang sungguhan tidak diuji di sini.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { openImap } from '../dist/imap.js'
import { loadProviders } from '../dist/providers.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { createSync, MAX_PER_PULL, readLastSync, SyncError } from '../dist/sync.js'
import { tempDir } from './bantuan.js'

const ORIGIN = 'http://localhost'
const NOW = new Date('2026-01-31T03:00:00.000Z')
const DAY_MS = 86_400_000

// Email uji. Domainnya memakai akhiran .test yang tidak pernah dipakai sungguhan.
const message = (over = {}) => ({
  uid: 1, id: '<m1@bank.test>', address: 'info@bank.test', subject: '[UJI] Transaksi',
  receivedAt: '2026-01-30T01:00:00.000Z', size: 500, body: '[UJI] isi email', ...over,
})
const mime = (m) =>
  new TextEncoder().encode(
    `${m.id ? `Message-ID: ${m.id}\r\n` : ''}From: [UJI] Bank <${m.address}>\r\nSubject: ${m.subject}\r\n` +
      `Content-Type: text/plain\r\n\r\n${m.body}`,
  )

// Kotak surat tiruan. Mencatat apa saja yang diminta penarik.
function mailbox(messages, fail = {}) {
  const log = { opened: 0, closed: 0, listed: [], fetched: [] }
  const open = async () => {
    log.opened++
    if (fail.open) throw fail.open
    return {
      async list(domains, since) {
        log.listed.push({ domains, since })
        return messages.map((m) => ({
          uid: m.uid, messageId: m.id, from: m.address, subject: m.subject, receivedAt: m.receivedAt, size: m.size,
        }))
      },
      async fetchRaw(uid) {
        log.fetched.push(uid)
        if (fail.fetch) throw fail.fetch
        return mime(messages.find((m) => m.uid === uid))
      },
      async close() {
        log.closed++
        if (fail.close) throw fail.close
      },
    }
  }
  return { open, log }
}

async function setup(messages = [message()], fail) {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  // Bawaan dimatikan supaya yang aktif hanya penyedia uji.
  for (const p of await loadProviders(store)) await store.updateProvider(p.id, { ...p, active: false })
  await store.addProvider({ name: '[UJI] Bank', domain: 'bank.test', acceptWords: '', rejectWords: '', active: true })
  const box = mailbox(messages, fail)
  const sync = createSync(store, box.open, { sinceDays: 30, now: () => NOW })
  return { store, sync, log: box.log }
}

function page(store, sync) {
  const app = createApp(() => ({ store, webhookSecret: 's', allowedHosts: ['localhost'], sync }))
  const get = (path) => app.request(`${ORIGIN}${path}`)
  const post = (path, headers = { Origin: ORIGIN }) =>
    app.request(`${ORIGIN}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers } })
  return { get, post }
}

test('WB-170 penarikan menyimpan email baru dengan waktu dari kotak surat, dan hanya meminta penyedia yang aktif', async () => {
  const { store, sync, log } = await setup([
    message(),
    message({ uid: 2, id: '<m2@mail.bank.test>', address: 'info@mail.bank.test', subject: '[UJI] Subdomain', receivedAt: '2026-01-29T01:00:00.000Z' }),
    // Pencarian di server mencocokkan potongan teks. Dua ini ikut ditemukan, tetapi bukan dari penyedia.
    message({ uid: 3, id: '<m3@bankbank.test>', address: 'promo@bankbank.test' }),
    message({ uid: 4, id: '<m4@lain.test>', address: null }),
  ])
  const result = await sync()
  assert.deepEqual(result, { ok: true, at: NOW.toISOString(), added: 2, known: 0, headerOnly: 0, more: false })
  assert.deepEqual(log.fetched, [1, 2], 'email dari domain yang hanya mirip tidak diunduh')

  assert.deepEqual(log.listed[0].domains, ['bank.test'], 'penyedia yang mati tidak diminta')
  assert.equal(log.listed[0].since.getTime(), NOW.getTime() - 30 * DAY_MS)
  assert.equal(log.closed, 1, 'sesi ditutup')

  const emails = await store.listEmails()
  assert.deepEqual(emails.map((e) => [e.messageId, e.receivedAt, e.status, e.text.trim()]), [
    ['<m1@bank.test>', '2026-01-30T01:00:00.000Z', 'baru', '[UJI] isi email'],
    ['<m2@mail.bank.test>', '2026-01-29T01:00:00.000Z', 'baru', '[UJI] isi email'],
  ])
  assert.deepEqual(await readLastSync(store), result)
})

test('WB-171 penarikan kedua tidak mengunduh ulang dan tidak menggandakan', async () => {
  const { store, sync, log } = await setup()
  await sync()
  const second = await sync()
  assert.deepEqual([second.added, second.known], [0, 1])
  assert.deepEqual(log.fetched, [1], 'isi hanya diunduh sekali')
  assert.equal((await store.listEmails()).length, 1)
})

test('WB-172 tanpa penyedia yang aktif tidak ada sambungan yang dibuka', async () => {
  const { store, sync, log } = await setup()
  for (const p of await store.listProviders()) await store.updateProvider(p.id, { ...p, active: false })
  const result = await sync()
  assert.deepEqual(result, { ok: false, at: NOW.toISOString(), reason: 'tanpa-penyedia' })
  assert.equal(log.opened, 0)
})

test('WB-173 email di atas 5 MB tidak diunduh, hanya pengirim dan subjeknya yang disimpan', async () => {
  const { store, sync, log } = await setup([message({ size: 5_000_001 })])
  const result = await sync()
  assert.deepEqual([result.added, result.headerOnly], [0, 1])
  assert.deepEqual(log.fetched, [])
  const [email] = await store.listEmails()
  assert.deepEqual([email.sender, email.subject, email.text, email.html], ['info@bank.test', '[UJI] Transaksi', null, null])
  assert.deepEqual([(await sync()).headerOnly, (await store.listEmails()).length], [0, 1], 'tidak tercatat dua kali')

  // Tanpa Message-ID dan terlalu besar: pengenalnya pengirim dan waktu terima, dan tetap tidak tergandakan.
  const noId = await setup([message({ id: null, size: 5_000_001 })])
  await noId.sync()
  await noId.sync()
  assert.deepEqual((await noId.store.listEmails()).map((e) => e.messageId), ['tanpa-id:info@bank.test:2026-01-30T01:00:00.000Z'])
})

test('WB-174 satu penarikan dibatasi, yang terbaru dulu, sisanya ditarik berikutnya', async () => {
  const many = Array.from({ length: MAX_PER_PULL + 3 }, (_, i) =>
    message({ uid: i + 1, id: `<m${i + 1}@bank.test>`, receivedAt: new Date(NOW.getTime() - (i + 1) * 3_600_000).toISOString() }),
  )
  // Urutan dari server tidak dijamin, jadi dibalik: yang paling lama datang lebih dulu.
  const { store, sync, log } = await setup([...many].reverse())
  const first = await sync()
  assert.deepEqual([first.added, first.more], [MAX_PER_PULL, true])
  assert.deepEqual(log.fetched.slice(0, 3), [1, 2, 3], 'yang terbaru diunduh lebih dulu')
  assert.equal(log.fetched.includes(MAX_PER_PULL + 1), false, 'tiga yang paling lama belum diunduh')

  const second = await sync()
  assert.deepEqual([second.added, second.known, second.more], [3, MAX_PER_PULL, false])
  assert.equal((await store.listEmails(500)).length, MAX_PER_PULL + 3)

  // Email yang terlalu besar ikut dihitung ke batas, walau isinya tidak diunduh.
  const big = await setup(many.map((m) => ({ ...m, size: 5_000_001 })))
  const capped = await big.sync()
  assert.deepEqual([capped.headerOnly, capped.more], [MAX_PER_PULL, true])
})

test('WB-175 kegagalan dicatat dengan jenisnya, masuk log, dan tampil di halaman tanpa pesan aslinya', async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  const login = await setup([message()], { open: new SyncError('login', 'rincian-dari-server') })
  const result = await login.sync()
  assert.deepEqual(result, { ok: false, at: NOW.toISOString(), reason: 'login' })
  assert.match(String(logged.mock.calls[0].arguments[0]), /Penarikan email gagal \(login\)/)
  assert.equal(logged.mock.calls[0].arguments[1], 'rincian-dari-server', 'penyebab asli masuk log')

  const html = await (await page(login.store, login.sync).get('/')).text()
  assert.match(html, /<div class="kabar tarik gagal" role="status">/)
  assert.match(html, /gagal\. Gmail menolak login\. Periksa GMAIL_USER dan GMAIL_APP_PASSWORD/)
  assert.doesNotMatch(html, /undefined/)
  assert.match(html, /Coba tarik lagi/)
  assert.doesNotMatch(html, /rincian-dari-server/)
  assert.doesNotMatch(await login.store.getSetting('sinkron_terakhir'), /rincian-dari-server/)

  // Kegagalan di tengah jalan: jenisnya 'lain', dan sesinya tetap ditutup.
  const broken = await setup([message()], { fetch: new Error('putus') })
  assert.equal((await broken.sync()).reason, 'lain')
  assert.equal(broken.log.closed, 1)
  assert.match(await (await page(broken.store, broken.sync).get('/')).text(), /tercatat di log aplikasi\. Periksa log itu, lalu tarik lagi\./)
  assert.equal((await setup([message()], { open: new SyncError('koneksi', 'x') }).then((s) => s.sync())).reason, 'koneksi')
})

test('WB-176 dua panggilan bersamaan hanya membuka satu sambungan', async () => {
  const { sync, log } = await setup()
  const [a, b] = await Promise.all([sync(), sync()])
  assert.equal(log.opened, 1)
  assert.deepEqual(a, b)
  await sync()
  assert.equal(log.opened, 2, 'setelah selesai, penarikan berikutnya jalan lagi')
})

test('WB-177 email tanpa Message-ID diberi sidik jari dari isinya dan tetap tidak tergandakan', async () => {
  const { store, sync } = await setup([message({ id: null })])
  await sync()
  const second = await sync()
  const emails = await store.listEmails()
  assert.equal(emails.length, 1)
  assert.match(emails[0].messageId, /^sha256:[0-9a-f]{64}$/)
  assert.deepEqual([second.added, second.known], [0, 1])
})

test('WB-178 tanpa penarik tidak ada tombol dan alamat /sinkron tidak ada', async () => {
  const { store } = await setup()
  const { get, post } = page(store, undefined)
  const html = await (await get('/')).text()
  assert.doesNotMatch(html, /action="\/sinkron"/)
  assert.match(html, /Penarik Gmail belum diatur\. Isi GMAIL_USER dan GMAIL_APP_PASSWORD di berkas \.env/)
  assert.equal((await post('/sinkron')).status, 404)
})

test('WB-179 tombol tarik menjalankan penarikan, kembali ke daftar, dan hasilnya tertulis di sana', async () => {
  const { store, sync } = await setup()
  const { get, post } = page(store, sync)

  const before = await (await get('/')).text()
  assert.match(before, /Email dari Gmail belum pernah ditarik\./)
  assert.match(before, /<form method="post" action="\/sinkron"><button class="tombol" type="submit">Tarik email sekarang<\/button><\/form>/)
  assert.equal(before.match(/class="tombol"/g).length, 1, 'saat daftar kosong, menarik email adalah satu-satunya tombol utama')

  assert.equal((await post('/sinkron', {})).status, 403, 'tanpa Origin ditolak, sama dengan formulir lain')
  assert.equal((await store.listEmails()).length, 0)

  const res = await post('/sinkron')
  assert.deepEqual([res.status, res.headers.get('location')], [303, '/'])
  const after = await (await get('/')).text()
  assert.match(after, /Terakhir ditarik Sabtu, 31 Jan 2026 pukul 10\.00 WIB: 1 email baru, 0 sudah ada\./)
  assert.match(after, /\[UJI\] Transaksi/)
  assert.match(after, /<button class="tombol kedua" type="submit">Tarik email sekarang<\/button>/, 'setelah ada isi, tombolnya mundur')
})

test('WB-180 catatan penarikan yang rusak dianggap belum pernah menarik', async () => {
  const { store, sync } = await setup()
  // JSON yang rusak, lalu JSON yang sah tetapi bentuknya salah.
  for (const broken of ['{rusak', '{"at":"2026-01-31T03:00:00.000Z"}', '{"ok":false,"at":"2026-01-31T03:00:00.000Z","reason":"<b>x</b>"}', '{"ok":true,"at":"kapan","added":1,"known":0,"headerOnly":0,"more":false}']) {
    await store.setSetting('sinkron_terakhir', broken)
    assert.equal(await readLastSync(store), null, broken)
  }
  assert.match(await (await page(store, sync).get('/')).text(), /belum pernah ditarik/)
})

test('WB-181 gagal menutup sambungan tidak menggantikan hasil penarikan', async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  const { store, sync } = await setup([message()], { close: new Error('putus saat pamit') })
  const result = await sync()
  assert.deepEqual([result.ok, result.added], [true, 1])
  assert.equal((await store.listEmails()).length, 1)
  assert.match(String(logged.mock.calls[0].arguments[0]), /tidak tertutup rapi/)
})

// Klien IMAP tiruan dengan bentuk yang dipakai src/imap.ts. Mencatat tiap panggilan.
function imapClient(over = {}) {
  const calls = []
  const client = {
    usable: true,
    on() {},
    async connect() {
      if (over.connect) throw over.connect
    },
    async list() {
      return over.boxes ?? [{ path: 'INBOX' }, { path: '[Gmail]/Semua Email', specialUse: '\\All' }]
    },
    async getMailboxLock(path, options) {
      calls.push(['lock', path, options])
      return { path, release: () => calls.push(['release']) }
    },
    async search(query, options) {
      calls.push(['search', query, options])
      return 'search' in over ? over.search : [11]
    },
    async *fetch(range, query, options) {
      calls.push(['fetch', range, query, options])
      yield {
        uid: 11, size: 10, internalDate: new Date('2026-01-30T01:00:00.000Z'),
        envelope: { messageId: '<m1@bank.test>', subject: '[UJI] Transaksi', from: [{ address: 'info@bank.test' }] },
      }
    },
    async fetchOne(uid, query, options) {
      calls.push(['fetchOne', uid, query, options])
      if (over.fetchOne) {
        client.usable = false
        throw over.fetchOne
      }
      return { uid, source: Buffer.from('[UJI] mentah') }
    },
    async logout() {
      calls.push(['logout'])
    },
    close: () => calls.push(['close']),
  }
  return { client, calls }
}
const IMAP = { host: 'surat.test', port: 993, user: 'uji@contoh.test', password: 'kunci-uji' }

test('WB-182 sesi IMAP membuka kotak surat baca saja, di folder Semua Email kalau ada', async () => {
  const { client, calls } = imapClient()
  let options
  const session = await openImap(IMAP, (o) => {
    options = o
    return client
  })
  assert.deepEqual([options.host, options.port, options.secure, options.logger], ['surat.test', 993, true, false])
  assert.deepEqual(calls[0], ['lock', '[Gmail]/Semua Email', { readOnly: true }])

  const since = new Date('2026-01-01T00:00:00.000Z')
  assert.deepEqual(await session.list(['bank.test', 'dompet.test'], since), [
    { uid: 11, messageId: '<m1@bank.test>', from: 'info@bank.test', subject: '[UJI] Transaksi', receivedAt: '2026-01-30T01:00:00.000Z', size: 10 },
  ])
  assert.deepEqual(calls[1], ['search', { since, or: [{ from: 'bank.test' }, { from: 'dompet.test' }] }, { uid: true }])
  assert.deepEqual(calls[2], ['fetch', [11], { uid: true, envelope: true, internalDate: true, size: true }, { uid: true }])

  assert.equal(Buffer.from(await session.fetchRaw(11)).toString(), '[UJI] mentah')
  assert.deepEqual(calls[3], ['fetchOne', 11, { source: true }, { uid: true }])

  await session.close()
  assert.deepEqual(calls.slice(4), [['release'], ['logout']])
  // Server tanpa folder Semua Email memakai INBOX, tetap baca saja.
  const plain = imapClient({ boxes: [{ path: 'INBOX' }] })
  await openImap(IMAP, () => plain.client)
  assert.deepEqual(plain.calls[0], ['lock', 'INBOX', { readOnly: true }])
})

test('WB-183 sesi IMAP membedakan login ditolak, sambungan gagal, pencarian ditolak, dan sambungan putus', async () => {
  const reasonOf = (work) => work.then(() => 'berhasil', (err) => (err instanceof SyncError ? err.reason : `lain: ${err.message}`))
  const denied = Object.assign(new Error('Invalid credentials'), { authenticationFailed: true })
  assert.equal(await reasonOf(openImap(IMAP, () => imapClient({ connect: denied }).client)), 'login')
  assert.equal(await reasonOf(openImap(IMAP, () => imapClient({ connect: new Error('ECONNREFUSED') }).client)), 'koneksi')

  // Pencarian yang ditolak server bukan kotak surat kosong.
  const refused = await openImap(IMAP, () => imapClient({ search: false }).client)
  assert.equal(await reasonOf(refused.list(['bank.test'], new Date())), 'lain: Server surat menolak pencarian email')
  const empty = await openImap(IMAP, () => imapClient({ search: [] }).client)
  assert.deepEqual(await empty.list(['bank.test'], new Date()), [])

  const dropped = await openImap(IMAP, () => imapClient({ fetchOne: new Error('socket hang up') }).client)
  assert.equal(await reasonOf(dropped.fetchRaw(11)), 'koneksi')
})
