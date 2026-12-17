import { classify } from './providers.js'
import type { Provider, Store } from './store.js'

// Bentuk email yang diterima semua pintu (penarik IMAP, handler email Cloudflare, webhook).
export type IncomingEmail = {
  messageId: string
  from: string
  envelopeFrom?: string
  subject?: string
  text?: string
  html?: string
  headers?: Record<string, string>
}

// Email bank berukuran belasan KB. Di atas batas ini isinya tidak disimpan.
export const MAX_BODY_BYTES = 1_000_000
// Baris header email dibatasi 998 karakter oleh standarnya (RFC 5322).
// Kolom pendek yang lebih panjang dari ini dipotong.
const MAX_FIELD_CHARS = 1000
// Header yang lebih besar dari ini tidak disimpan.
const MAX_HEADERS_CHARS = 100_000

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const optionalText = (v: unknown) => v === undefined || typeof v === 'string'
const optionalTextMap = (v: unknown) =>
  v === undefined ||
  (typeof v === 'object' && v !== null && !Array.isArray(v) &&
    Object.values(v).every((x) => typeof x === 'string'))
const short = (v: string) => v.trim().slice(0, MAX_FIELD_CHARS)

// Memeriksa JSON dari luar. Mengembalikan null kalau bentuknya salah.
export function parseIncoming(input: unknown): IncomingEmail | null {
  if (typeof input !== 'object' || input === null) return null
  const e = input as Record<string, unknown>
  if (!isText(e.messageId) || !isText(e.from)) return null
  if (![e.envelopeFrom, e.subject, e.text, e.html].every(optionalText)) return null
  if (!optionalTextMap(e.headers)) return null
  return e as IncomingEmail
}

// providers: aturan penyedia yang berlaku. Kalau tidak diberikan, semua email berstatus 'baru'.
// receivedAt: kapan email itu sampai di kotak surat, kalau pintunya tahu (penarik IMAP tahu).
// Tanpa itu dipakai waktu sekarang, karena webhook dan Cloudflare menerima email saat itu juga.
export async function ingest(
  store: Store,
  email: IncomingEmail,
  providers?: Provider[],
  receivedAt?: string,
): Promise<'baru' | 'ganda'> {
  const size = (email.text?.length ?? 0) + (email.html?.length ?? 0)
  const tooBig = size > MAX_BODY_BYTES

  const headersJson = email.headers ? JSON.stringify(email.headers) : null

  const isNew = await store.saveEmail({
    messageId: short(email.messageId),
    receivedAt: receivedAt ?? new Date().toISOString(),
    sender: short(email.from),
    envelopeSender: email.envelopeFrom ? short(email.envelopeFrom) : null,
    subject: email.subject ? short(email.subject) : null,
    text: tooBig ? null : (email.text ?? null),
    html: tooBig ? null : (email.html ?? null),
    headersJson: headersJson && headersJson.length <= MAX_HEADERS_CHARS ? headersJson : null,
    size,
    status: providers ? classify(email.from, email.subject ?? null, providers) : 'baru',
  })
  return isNew ? 'baru' : 'ganda'
}
