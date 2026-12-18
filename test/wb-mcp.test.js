// White box: pintu MCP. Dipanggil lewat app.request dengan JSON-RPC, seperti yang dikirim klien MCP.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../dist/app.js'
import { handleMcp } from '../dist/mcp.js'
import { sqliteStore } from '../dist/store-sqlite.js'
import { monthRange } from '../dist/waktu.js'
import { tempDir } from './bantuan.js'

function setup(mcpToken = 'token-uji') {
  const store = sqliteStore(join(tempDir(), 'uji.db'), './migrations')
  const app = createApp(() => ({
    store,
    webhookSecret: undefined,
    allowedHosts: ['localhost'],
    mcpToken,
    mcp: (request) => handleMcp(store, request),
  }))
  const send = (method, params, token = 'token-uji') =>
    app.request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
  // Memanggil satu alat, mengembalikan { data, isError }. data adalah JSON kalau bisa dibaca, teks kalau tidak.
  const call = async (name, args = {}) => {
    const { result } = await (await send('tools/call', { name, arguments: args })).json()
    const text = result.content[0].text
    let data = text
    try {
      data = JSON.parse(text)
    } catch {
      // pesan gagal berupa kalimat biasa
    }
    return { data, isError: Boolean(result.isError) }
  }
  return { store, app, send, call }
}

const trx = (over = {}) => ({ date: '2026-01-02', time: '00:30', amount: 25000, direction: 'keluar', merchant: '[UJI] Lewat MCP', ...over })
const saveEmail = (store, id = 'm1') =>
  store.saveEmail({
    messageId: id, receivedAt: '2026-01-02T01:00:00.000Z', sender: 'a@bank.test', envelopeSender: null,
    subject: '[UJI] subjek', text: '[UJI] isi email', html: null, headersJson: '{}', size: 10,
  })

test('WB-160 the MCP endpoint does not exist if the token is empty, and rejects a wrong or missing token', async () => {
  assert.equal((await setup('').send('tools/list', {})).status, 404)
  const { send } = setup()
  assert.equal((await send('tools/list', {}, 'salah')).status, 401)
  assert.equal((await send('tools/list', {}, null)).status, 401)
  assert.equal((await send('tools/list', {})).status, 200)
})

test('WB-161 initialization names the server, and the tool list has five tools', async () => {
  const { send } = setup()
  const init = await (
    await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'uji', version: '0' } })
  ).json()
  assert.equal(init.result.serverInfo.name, 'wragad')
  const { result } = await (await send('tools/list', {})).json()
  assert.deepEqual(result.tools.map((t) => t.name).sort(), ['add_transaction', 'get_email', 'list_emails', 'list_transactions', 'month_summary'])
  const readOnly = result.tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name).sort()
  assert.deepEqual(readOnly, ['get_email', 'list_emails', 'list_transactions', 'month_summary'])
})

test('WB-162 recording through MCP: saved with source mcp, then readable in the list and summary', async () => {
  const { call, store } = setup()
  await store.addCategory('[UJI] Kategori A')
  const added = await call('add_transaction', trx({ category: '[uji] kategori a', account: 'Tunai', note: 'catatan' }))
  assert.equal(added.isError, false)
  assert.deepEqual(added.data, {
    id: 1, date: '2026-01-02', time: '00:30', amount: 25000, direction: 'keluar', merchant: '[UJI] Lewat MCP',
    account: 'Tunai', category: '[UJI] Kategori A', note: 'catatan', source: 'mcp', emailId: null,
  })
  await call('add_transaction', trx({ amount: 90000, direction: 'masuk' }))
  const list = await call('list_transactions', { month: '2026-01' })
  assert.equal(list.data.month, '2026-01')
  assert.equal(list.data.transactions.length, 2)
  const summary = await call('month_summary', { month: '2026-01' })
  assert.equal(summary.data.outgoing, 25000)
  assert.equal(summary.data.incoming, 90000)
  assert.equal((await call('list_transactions', { month: '2026-02' })).data.transactions.length, 0)
})

test('WB-163 wrong input is rejected with a message and not saved', async () => {
  const { call, store } = setup()
  for (const bad of [{ date: '2026-02-31' }, { time: '25:00' }, { merchant: ' ' }, { category: 'tidak ada' }, { emailId: 99 }]) {
    const res = await call('add_transaction', trx(bad))
    assert.equal(res.isError, true, JSON.stringify(bad))
    assert.equal(typeof res.data, 'string')
  }
  for (const bad of [{ amount: 1.5 }, { amount: 0 }, { amount: -5 }, { direction: 'lain' }]) {
    const body = await (await setup().send('tools/call', { name: 'add_transaction', arguments: trx(bad) })).json()
    assert.ok(body.error || body.result.isError, JSON.stringify(bad))
  }
  assert.equal((await call('list_transactions', { month: '2026-13' })).isError, true)
  assert.equal((await call('month_summary', { month: 'abc' })).isError, true)
  assert.equal((await call('list_transactions', { month: '' })).isError, false, 'an empty month means the current month')
  const { from, to } = monthRange('2026-01')
  assert.equal((await store.listTransactions(from, to)).length, 0)
})

test('WB-164 reading an email then recording it: the email is marked read and cannot be recorded twice', async () => {
  const { call, store } = setup()
  await saveEmail(store)
  const emails = await call('list_emails', { status: 'baru' })
  assert.deepEqual(emails.data.map((e) => [e.id, e.subject, e.status]), [[1, '[UJI] subjek', 'baru']])
  assert.equal('text' in emails.data[0], false, 'the list carries no email body')
  const email = await call('get_email', { id: 1 })
  assert.equal(email.data.text, '[UJI] isi email')
  assert.equal(email.data.truncated, false)
  const added = await call('add_transaction', trx({ emailId: 1 }))
  assert.equal(added.data.emailId, 1)
  assert.equal((await store.getEmail(1)).status, 'terparse')
  const twice = await call('add_transaction', trx({ emailId: 1 }))
  assert.equal(twice.isError, true)
  assert.match(twice.data, /has already been recorded/)
  assert.equal((await call('list_emails', { status: 'baru' })).data.length, 0)
  assert.equal((await call('get_email', { id: 99 })).isError, true)
  // Email yang hanya punya versi HTML tetap bisa dibaca.
  await store.saveEmail({
    messageId: 'html', receivedAt: '2026-01-03T01:00:00.000Z', sender: 'a@bank.test', envelopeSender: null,
    subject: '[UJI] html', text: null, html: '<p>[UJI] isi html</p>', headersJson: '{}', size: 10,
  })
  const htmlOnly = await call('get_email', { id: 2 })
  assert.equal(htmlOnly.data.format, 'html')
  assert.equal(htmlOnly.data.text, '<p>[UJI] isi html</p>')
  assert.equal(email.data.format, 'text')
})

test('WB-166 the email list filters in storage, so a matching older email is not hidden behind newer ones', async () => {
  const { call, store } = setup()
  await saveEmail(store, 'lama')
  await store.setEmailStatus(1, 'gagal')
  for (let i = 0; i < 3; i++) await saveEmail(store, `baru-${i}`)
  assert.deepEqual((await call('list_emails', { status: 'gagal', limit: 1 })).data.map((e) => e.id), [1])
  assert.equal((await call('list_emails', { limit: 2 })).data.length, 2)
})

test('WB-167 an oversized MCP request body gets a JSON 413, not an HTML page', async () => {
  const { app } = setup()
  const res = await app.request('http://localhost/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-uji' },
    body: JSON.stringify({ isi: 'x'.repeat(1_100_000) }),
  })
  assert.equal(res.status, 413)
  assert.deepEqual(await res.json(), { error: 'request body is larger than 1 MB' })
})

test('WB-165 a very long email body is cut and marked as truncated', async () => {
  const { call, store } = setup()
  await store.saveEmail({
    messageId: 'besar', receivedAt: '2026-01-02T01:00:00.000Z', sender: 'a@bank.test', envelopeSender: null,
    subject: '[UJI]', text: 'x'.repeat(30_000), html: null, headersJson: '{}', size: 30_000,
  })
  const email = await call('get_email', { id: 1 })
  assert.equal(email.data.text.length, 20_000)
  assert.equal(email.data.truncated, true)
})
