// Menarik email dari kotak surat ke Wragad. Berkas ini tidak tahu IMAP: ia menerima "sesi surat"
// dari luar, jadi bisa diuji dengan sesi tiruan. Sesi yang sungguhan ada di imap.ts.
import PostalMime from 'postal-mime'
import { ingest } from './ingest.js'
import { loadProviders, senderDomain } from './providers.js'
import type { Store } from './store.js'

// Ringkasan satu email tanpa isinya. Murah diambil, jadi dipakai untuk memilih mana yang perlu diunduh.
export type Envelope = {
  uid: number
  messageId: string | null
  from: string | null
  subject: string | null
  // Kapan server surat menerima email itu, dalam UTC.
  receivedAt: string
  size: number
}

export type MailSession = {
  // Email dari salah satu domain itu, yang diterima sejak tanggal itu.
  list(domains: string[], since: Date): Promise<Envelope[]>
  // Isi mentah satu email. Tidak boleh menandai email itu sudah dibaca.
  fetchRaw(uid: number): Promise<Uint8Array>
  close(): Promise<void>
}

export type SyncFailure = 'login' | 'koneksi' | 'tanpa-penyedia' | 'lain'

export type SyncResult =
  | { ok: true; at: string; added: number; known: number; headerOnly: number; more: boolean }
  | { ok: false; at: string; reason: SyncFailure }

// Dilempar sesi surat supaya halaman bisa menyebut penyebab yang bisa diperbaiki pemakai.
export class SyncError extends Error {
  constructor(
    readonly reason: 'login' | 'koneksi',
    detail: string,
  ) {
    super(detail)
  }
}

// Di atas ukuran ini isi email tidak diunduh, hanya keterangannya yang dicatat. Sama dengan pintu Cloudflare.
const MAX_RAW_BYTES = 5_000_000
// Satu kali tarik memproses paling banyak sekian email baru, supaya tombolnya tidak membuat halaman
// menunggu lama. Sisanya ditarik berikutnya.
export const MAX_PER_PULL = 100
const LAST_SYNC_KEY = 'sinkron_terakhir'
const DAY_MS = 86_400_000

async function sha256Hex(data: Uint8Array): Promise<string> {
  // Disalin dulu: digest hanya menerima larik yang punya memorinya sendiri.
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(data))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Hasil penarikan terakhir, untuk ditampilkan di halaman Email masuk.
export async function readLastSync(store: Store): Promise<SyncResult | null> {
  const saved = await store.getSetting(LAST_SYNC_KEY)
  if (!saved) return null
  try {
    const value: unknown = JSON.parse(saved)
    return isSyncResult(value) ? value : null
  } catch {
    // Nilai yang rusak diperlakukan seperti belum pernah menarik. Penarikan berikutnya menimpanya.
    return null
  }
}

// Hasil penarikan milik sambungan yang lama tidak berlaku untuk yang baru, misalnya penolakan login sebelum
// Gmail disambungkan lagi. Kosong sama dengan belum pernah menarik.
export const forgetLastSync = (store: Store) => store.setSetting(LAST_SYNC_KEY, '')

const FAILURES: readonly string[] = ['login', 'koneksi', 'tanpa-penyedia', 'lain']
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0

// Catatan di database bisa saja ditulis versi lama atau diubah tangan, jadi bentuknya diperiksa penuh.
function isSyncResult(value: unknown): value is SyncResult {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (typeof v.at !== 'string' || Number.isNaN(Date.parse(v.at))) return false
  if (v.ok === false) return typeof v.reason === 'string' && FAILURES.includes(v.reason)
  return v.ok === true && [v.added, v.known, v.headerOnly].every(isCount) && typeof v.more === 'boolean'
}

export function createSync(
  store: Store,
  open: () => Promise<MailSession>,
  options: { sinceDays: number; now?: () => Date },
): () => Promise<SyncResult> {
  const now = options.now ?? (() => new Date())
  let running: Promise<SyncResult> | null = null

  async function pull(at: string): Promise<SyncResult> {
    const providers = await loadProviders(store)
    // Hanya email dari penyedia yang aktif yang diminta ke server. Email lain tidak pernah diunduh.
    const domains = providers.filter((p) => p.active).map((p) => p.domain)
    if (domains.length === 0) return { ok: false, at, reason: 'tanpa-penyedia' }

    const session = await open()
    try {
      const since = new Date(now().getTime() - options.sinceDays * DAY_MS)
      // Pencarian di server mencocokkan potongan teks, jadi "jago.com" ikut menemukan "bankjago.com".
      // Yang lolos ke sini hanya alamat yang domainnya memang milik penyedia aktif, atau subdomainnya.
      const fromActive = (from: string | null) => {
        const domain = from ? senderDomain(from) : ''
        return domains.some((d) => domain === d || domain.endsWith(`.${d}`))
      }
      const envelopes = (await session.list(domains, since)).filter((e) => fromActive(e.from))
      // Yang terbaru dulu. Kalau terpotong batas, yang tertinggal adalah yang lama.
      envelopes.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))

      let added = 0
      let known = 0
      let headerOnly = 0
      let processed = 0
      let more = false
      for (const e of envelopes) {
        // Email tanpa Message-ID tidak bisa dicek di sini, jadi diunduh lagi tiap penarikan.
        // Ia tetap tidak tergandakan, karena sidik jarinya sama.
        if (e.messageId && (await store.hasEmail(e.messageId.trim()))) {
          known++
          continue
        }
        if (processed >= MAX_PER_PULL) {
          more = true
          break
        }
        processed++
        if (e.size > MAX_RAW_BYTES) {
          const outcome = await ingest(
            store,
            {
              // Isinya tidak diunduh, jadi tidak ada sidik jari isi. Pengenalnya pengirim dan waktu terima.
              messageId: e.messageId ?? `tanpa-id:${e.from ?? ''}:${e.receivedAt}`,
              from: e.from ?? 'unknown',
              subject: e.subject ?? undefined,
            },
            providers,
            e.receivedAt,
          )
          if (outcome === 'baru') headerOnly++
          else known++
          continue
        }
        const raw = await session.fetchRaw(e.uid)
        const parsed = await PostalMime.parse(raw)
        const outcome = await ingest(
          store,
          {
            // Email tanpa Message-ID diberi sidik jari dari isinya, supaya tetap idempoten.
            messageId: parsed.messageId || e.messageId || `sha256:${await sha256Hex(raw)}`,
            from: parsed.from?.address || e.from || 'unknown',
            subject: parsed.subject ?? e.subject ?? undefined,
            text: parsed.text,
            html: parsed.html,
            headers: Object.fromEntries(parsed.headers.map((h) => [h.key, h.value])),
          },
          providers,
          e.receivedAt,
        )
        if (outcome === 'baru') added++
        else known++
      }
      return { ok: true, at, added, known, headerOnly, more }
    } finally {
      // Gagal menutup sambungan tidak boleh menggantikan hasil penarikan, yang emailnya sudah tersimpan.
      await session.close().catch((err) => console.error('Mail session did not close cleanly:', err instanceof Error ? err.message : err))
    }
  }

  async function run(): Promise<SyncResult> {
    const at = now().toISOString()
    let result: SyncResult
    try {
      result = await pull(at)
    } catch (err) {
      const reason = err instanceof SyncError ? err.reason : 'lain'
      // Penyebab aslinya masuk log. Yang disimpan dan ditampilkan hanya jenisnya.
      console.error(`Email pull failed (${reason}):`, err instanceof Error ? err.message : err)
      result = { ok: false, at, reason }
    }
    await store.setSetting(LAST_SYNC_KEY, JSON.stringify(result))
    return result
  }

  // Satu penarikan dalam satu waktu. Panggilan kedua saat yang pertama masih jalan mendapat hasil yang sama.
  return () => {
    running ??= run().finally(() => {
      running = null
    })
    return running
  }
}
