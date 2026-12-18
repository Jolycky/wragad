// White box: store-sqlite.ts. Menguji SQL sungguhan dan pelari migrasi di berkas sementara.
import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { sqliteStore } from '../dist/store-sqlite.js'
import { tempDir } from './bantuan.js'

const email = (n, receivedAt = `2026-01-0${n}T00:00:00.000Z`) => ({
  messageId: `m${n}`,
  receivedAt,
  sender: 'bank@contoh.test',
  envelopeSender: null,
  subject: `Subjek ${n}`,
  text: 'isi',
  html: null,
  headersJson: null,
  size: 3,
})

const newStore = () => {
  const path = join(tempDir(), 'sub', 'uji.db')
  return { path, store: sqliteStore(path, './migrations') }
}

test('WB-20 membuat folder database dan menjalankan migrasi', () => {
  const { path } = newStore()
  const db = new DatabaseSync(path)
  const names = db.prepare('SELECT nama FROM _migrasi').all().map((r) => r.nama)
  const sqlFiles = readdirSync('./migrations').filter((f) => f.endsWith('.sql')).sort()
  assert.deepEqual(names, sqlFiles)
  assert.equal(names[0], '0001_email_mentah.sql')
  assert.equal(db.prepare('SELECT count(*) AS n FROM email_mentah').get().n, 0)
})

test('WB-21 membuka database yang sama dua kali tidak mengulang migrasi', async () => {
  const { path, store } = newStore()
  await store.saveEmail(email(1))
  const again = sqliteStore(path, './migrations')
  assert.equal((await again.listEmails()).length, 1)
  const db = new DatabaseSync(path)
  assert.equal(db.prepare('SELECT count(*) AS n FROM _migrasi').get().n, readdirSync('./migrations').filter((f) => f.endsWith('.sql')).length)
})

test('WB-22 saveEmail mengembalikan true untuk baru, false untuk ganda', async () => {
  const { store } = newStore()
  assert.equal(await store.saveEmail(email(1)), true)
  assert.equal(await store.saveEmail({ ...email(1), subject: 'lain' }), false)
  const rows = await store.listEmails()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].subject, 'Subjek 1')
})

test('WB-23 baris yang dibaca punya nama kolom versi kode dan status bawaan', async () => {
  const { store } = newStore()
  await store.saveEmail(email(1))
  const row = await store.getEmail(1)
  assert.deepEqual(row, { id: 1, status: 'baru', readNote: null, ...email(1) })
  // Objek biasa, bukan objek tanpa prototype dari node:sqlite.
  assert.equal(Object.getPrototypeOf(row), Object.prototype)
})

test('WB-24 listEmails mengurutkan dari yang terbaru dan menghormati batas', async () => {
  const { store } = newStore()
  await store.saveEmail(email(2))
  await store.saveEmail(email(3))
  await store.saveEmail(email(1))
  assert.deepEqual((await store.listEmails()).map((r) => r.messageId), ['m3', 'm2', 'm1'])
  assert.deepEqual((await store.listEmails(2)).map((r) => r.messageId), ['m3', 'm2'])
})

test('WB-25 getEmail mengembalikan null untuk id yang tidak ada', async () => {
  const { store } = newStore()
  assert.equal(await store.getEmail(99), null)
})

test('WB-26 teks berisi tanda kutip dan SQL disimpan apa adanya', async () => {
  const { store } = newStore()
  const nasty = `x'); DROP TABLE email_mentah;--`
  await store.saveEmail({ ...email(1), messageId: nasty, subject: nasty })
  const row = await store.getEmail(1)
  assert.equal(row.messageId, nasty)
  assert.equal(row.subject, nasty)
})

test('WB-27 migrasi yang gagal dibatalkan utuh dan tidak dicatat', () => {
  const dir = tempDir()
  const migrations = join(dir, 'migrasi')
  mkdirSync(migrations)
  writeFileSync(join(migrations, '0001_baik.sql'), 'CREATE TABLE baik (x INTEGER);')
  writeFileSync(
    join(migrations, '0002_rusak.sql'),
    'CREATE TABLE setengah (x INTEGER); INSERT INTO tidak_ada VALUES (1);',
  )
  const path = join(dir, 'uji.db')
  assert.throws(() => sqliteStore(path, migrations), /Migrasi 0002_rusak\.sql gagal/)

  const db = new DatabaseSync(path)
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name)
  assert.ok(tables.includes('baik'))
  assert.ok(!tables.includes('setengah'), 'tabel dari migrasi yang gagal tidak boleh tersisa')
  const names = db.prepare('SELECT nama FROM _migrasi').all().map((r) => r.nama)
  assert.deepEqual(names, ['0001_baik.sql'])
})

test('WB-28 berkas selain .sql di folder migrasi diabaikan, urutan menurut nama', () => {
  const dir = tempDir()
  const migrations = join(dir, 'migrasi')
  mkdirSync(migrations)
  writeFileSync(join(migrations, '0002_b.sql'), 'CREATE TABLE b (x INTEGER REFERENCES a(x));')
  writeFileSync(join(migrations, '0001_a.sql'), 'CREATE TABLE a (x INTEGER PRIMARY KEY);')
  writeFileSync(join(migrations, 'catatan.txt'), 'bukan SQL')
  const path = join(dir, 'uji.db')
  sqliteStore(path, migrations)
  const names = new DatabaseSync(path).prepare('SELECT nama FROM _migrasi ORDER BY rowid').all().map((r) => r.nama)
  assert.deepEqual(names, ['0001_a.sql', '0002_b.sql'])
})
