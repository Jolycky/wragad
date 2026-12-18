// White box: ingest.ts. Tiap cabang di parseIncoming dan ingest punya satu uji.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import PostalMime from 'postal-mime'
import { ingest, MAX_BODY_BYTES, parseIncoming } from '../dist/ingest.js'
import { fakeStore } from './bantuan.js'

const valid = { messageId: 'a1', from: 'bank@contoh.test' }

test('WB-01 parseIncoming accepts the simplest email', () => {
  assert.deepEqual(parseIncoming(valid), valid)
})

test('WB-02 parseIncoming rejects non-objects', () => {
  for (const input of [null, undefined, 'teks', 42, true]) {
    assert.equal(parseIncoming(input), null)
  }
})

test('WB-03 parseIncoming rejects an empty messageId or from', () => {
  assert.equal(parseIncoming({ from: 'a' }), null)
  assert.equal(parseIncoming({ messageId: 'a' }), null)
  assert.equal(parseIncoming({ messageId: '   ', from: 'a' }), null)
  assert.equal(parseIncoming({ messageId: 'a', from: '' }), null)
  assert.equal(parseIncoming({ messageId: 1, from: 'a' }), null)
})

test('WB-04 parseIncoming rejects optional fields that are not text', () => {
  for (const key of ['envelopeFrom', 'subject', 'text', 'html']) {
    assert.equal(parseIncoming({ ...valid, [key]: { a: 1 } }), null, key)
    assert.equal(parseIncoming({ ...valid, [key]: 5 }), null, key)
  }
})

test('WB-05 parseIncoming accepts headers only as an object of text values', () => {
  assert.notEqual(parseIncoming({ ...valid, headers: { 'x-a': 'b' } }), null)
  assert.notEqual(parseIncoming({ ...valid, headers: {} }), null)
  assert.equal(parseIncoming({ ...valid, headers: 'teks' }), null)
  assert.equal(parseIncoming({ ...valid, headers: ['a'] }), null)
  assert.equal(parseIncoming({ ...valid, headers: null }), null)
  assert.equal(parseIncoming({ ...valid, headers: { a: { b: 1 } } }), null)
})

test('WB-06 ingest saves a new email and returns "baru"', async () => {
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

test('WB-07 ingest returns "ganda" for the same messageId', async () => {
  const store = fakeStore()
  assert.equal(await ingest(store, valid), 'baru')
  assert.equal(await ingest(store, { ...valid, subject: 'lain' }), 'ganda')
  assert.equal(store.rows.length, 1)
})

test('WB-08 ingest trims spaces around messageId and sender', async () => {
  const store = fakeStore()
  await ingest(store, { messageId: '  a1  ', from: '  bank@contoh.test ' })
  assert.equal(store.rows[0].messageId, 'a1')
  assert.equal(store.rows[0].sender, 'bank@contoh.test')
  // Jadi messageId yang hanya beda spasi dianggap ganda.
  assert.equal(await ingest(store, { messageId: 'a1', from: 'x' }), 'ganda')
})

test('WB-09 ingest fills null for missing fields', async () => {
  const store = fakeStore()
  await ingest(store, valid)
  const row = store.rows[0]
  for (const key of ['envelopeSender', 'subject', 'text', 'html', 'headersJson']) {
    assert.equal(row[key], null, key)
  }
  assert.equal(row.size, 0)
})

test('WB-10 ingest cuts short fields at 1000 characters', async () => {
  const store = fakeStore()
  const long = 'x'.repeat(5000)
  await ingest(store, { messageId: long, from: long, envelopeFrom: long, subject: long })
  const row = store.rows[0]
  for (const key of ['messageId', 'sender', 'envelopeSender', 'subject']) {
    assert.equal(row[key].length, 1000, key)
  }
})

test('WB-11 ingest saves a body exactly at the size limit', async () => {
  const store = fakeStore()
  await ingest(store, { ...valid, text: 'x'.repeat(MAX_BODY_BYTES) })
  assert.equal(store.rows[0].text.length, MAX_BODY_BYTES)
})

test('WB-12 ingest does not save a body over the limit, but records its size', async () => {
  const store = fakeStore()
  await ingest(store, { ...valid, text: 'x'.repeat(MAX_BODY_BYTES), html: 'y' })
  const row = store.rows[0]
  assert.equal(row.text, null)
  assert.equal(row.html, null)
  assert.equal(row.size, MAX_BODY_BYTES + 1)
})

test('WB-13 ingest saves headers as JSON, and drops them if too large', async () => {
  const store = fakeStore()
  await ingest(store, { ...valid, headers: { 'x-a': 'b' } })
  assert.equal(store.rows[0].headersJson, '{"x-a":"b"}')
  await ingest(store, { messageId: 'a2', from: 'x', headers: { besar: 'h'.repeat(200_000) } })
  assert.equal(store.rows[1].headersJson, null)
})

test('WB-14 an .eml fixture is parsed by postal-mime and saved in full', async () => {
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
