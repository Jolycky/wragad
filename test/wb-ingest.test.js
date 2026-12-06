// White box: ingest.ts. Tiap cabang di parseIncoming dan ingest punya satu uji.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import PostalMime from 'postal-mime'
import { ingest, MAX_BODY_BYTES, parseIncoming } from '../dist/ingest.js'
import { fakeStore } from './bantuan.js'

const valid = { messageId: 'a1', from: 'bank@contoh.test' }

test('WB-01 parseIncoming menerima email paling sederhana', () => {
  assert.deepEqual(parseIncoming(valid), valid)
})

test('WB-02 parseIncoming menolak yang bukan objek', () => {
  for (const input of [null, undefined, 'teks', 42, true]) {
    assert.equal(parseIncoming(input), null)
  }
})

test('WB-03 parseIncoming menolak messageId atau from yang kosong', () => {
  assert.equal(parseIncoming({ from: 'a' }), null)
  assert.equal(parseIncoming({ messageId: 'a' }), null)
  assert.equal(parseIncoming({ messageId: '   ', from: 'a' }), null)
  assert.equal(parseIncoming({ messageId: 'a', from: '' }), null)
  assert.equal(parseIncoming({ messageId: 1, from: 'a' }), null)
})

test('WB-04 parseIncoming menolak kolom pilihan yang bukan teks', () => {
  for (const key of ['envelopeFrom', 'subject', 'text', 'html']) {
    assert.equal(parseIncoming({ ...valid, [key]: { a: 1 } }), null, key)
    assert.equal(parseIncoming({ ...valid, [key]: 5 }), null, key)
  }
})

test('WB-05 parseIncoming hanya menerima headers berupa objek berisi teks', () => {
  assert.notEqual(parseIncoming({ ...valid, headers: { 'x-a': 'b' } }), null)
  assert.notEqual(parseIncoming({ ...valid, headers: {} }), null)
  assert.equal(parseIncoming({ ...valid, headers: 'teks' }), null)
  assert.equal(parseIncoming({ ...valid, headers: ['a'] }), null)
  assert.equal(parseIncoming({ ...valid, headers: null }), null)
  assert.equal(parseIncoming({ ...valid, headers: { a: { b: 1 } } }), null)
})

test('WB-06 ingest menyimpan email baru dan mengembalikan "baru"', async () => {
  const store = fakeStore()
  const result = await ingest(store, { ...valid, subject: 'Uji', text: 'halo', html: '<p>halo</p>' })
  assert.equal(result, 'baru')
  const row = store.rows[0]
  assert.equal(row.subject, 'Uji')
  assert.equal(row.text, 'halo')
  assert.equal(row.size, 'halo'.length + '<p>halo</p>'.length)
  // Waktu disimpan sebagai UTC, ISO 8601.
  assert.match(row.receivedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
})

test('WB-07 ingest mengembalikan "ganda" untuk messageId yang sama', async () => {
  const store = fakeStore()
  assert.equal(await ingest(store, valid), 'baru')
  assert.equal(await ingest(store, { ...valid, subject: 'lain' }), 'ganda')
  assert.equal(store.rows.length, 1)
})

test('WB-08 ingest membuang spasi di tepi messageId dan pengirim', async () => {
  const store = fakeStore()
  await ingest(store, { messageId: '  a1  ', from: '  bank@contoh.test ' })
  assert.equal(store.rows[0].messageId, 'a1')
  assert.equal(store.rows[0].sender, 'bank@contoh.test')
  // Jadi messageId yang hanya beda spasi dianggap ganda.
  assert.equal(await ingest(store, { messageId: 'a1', from: 'x' }), 'ganda')
})

test('WB-09 ingest mengisi null untuk kolom yang tidak ada', async () => {
  const store = fakeStore()
  await ingest(store, valid)
  const row = store.rows[0]
  for (const key of ['envelopeSender', 'subject', 'text', 'html', 'headersJson']) {
    assert.equal(row[key], null, key)
  }
  assert.equal(row.size, 0)
})

test('WB-10 ingest memotong kolom pendek di 1000 karakter', async () => {
  const store = fakeStore()
  const long = 'x'.repeat(5000)
  await ingest(store, { messageId: long, from: long, envelopeFrom: long, subject: long })
  const row = store.rows[0]
  for (const key of ['messageId', 'sender', 'envelopeSender', 'subject']) {
    assert.equal(row[key].length, 1000, key)
  }
})

test('WB-11 ingest menyimpan isi tepat di batas ukuran', async () => {
  const store = fakeStore()
  await ingest(store, { ...valid, text: 'x'.repeat(MAX_BODY_BYTES) })
  assert.equal(store.rows[0].text.length, MAX_BODY_BYTES)
})

test('WB-12 ingest tidak menyimpan isi di atas batas, tetapi mencatat ukurannya', async () => {
  const store = fakeStore()
  await ingest(store, { ...valid, text: 'x'.repeat(MAX_BODY_BYTES), html: 'y' })
  const row = store.rows[0]
  assert.equal(row.text, null)
  assert.equal(row.html, null)
  assert.equal(row.size, MAX_BODY_BYTES + 1)
})

test('WB-13 ingest menyimpan header sebagai JSON, dan membuangnya kalau terlalu besar', async () => {
  const store = fakeStore()
  await ingest(store, { ...valid, headers: { 'x-a': 'b' } })
  assert.equal(store.rows[0].headersJson, '{"x-a":"b"}')
  await ingest(store, { messageId: 'a2', from: 'x', headers: { besar: 'h'.repeat(200_000) } })
  assert.equal(store.rows[1].headersJson, null)
})

test('WB-14 fixture .eml diurai postal-mime lalu disimpan utuh', async () => {
  const raw = readFileSync(new URL('./fixtures/uji-sederhana.eml', import.meta.url))
  const parsed = await PostalMime.parse(raw)
  const store = fakeStore()
  const result = await ingest(store, {
    messageId: parsed.messageId,
    from: parsed.from.address,
    subject: parsed.subject,
    text: parsed.text,
    html: parsed.html,
    headers: Object.fromEntries(parsed.headers.map((h) => [h.key, h.value])),
  })
  assert.equal(result, 'baru')
  const row = store.rows[0]
  assert.equal(row.messageId, '<uji-eml-1@contoh.test>')
  assert.equal(row.sender, 'pengirim@contoh.test')
  assert.equal(row.subject, '[UJI] Email buatan untuk mencoba handler')
  assert.match(row.text, /Label A: nilai A/)
  assert.match(row.html, /<table>/)
  assert.equal(JSON.parse(row.headersJson)['message-id'], '<uji-eml-1@contoh.test>')
})
