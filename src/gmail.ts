// Menyambungkan Gmail lewat login Google (docs/21-spec-gmail-connect.md). Berkas ini mengurus tiga hal:
// masuk ke Google (OAuth dengan PKCE), menyimpan hasilnya di tabel settings, dan membuka sesi surat
// dengan access token baru tiap kali menarik. Hanya jalur Node yang memuatnya, karena Cloudflare
// tidak punya penarik Gmail.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { type ImapConfig, openImap } from './imap.js'
import type { Store } from './store.js'
import { forgetLastSync, type MailSession, SyncError } from './sync.js'

// IMAP hanya menerima scope ini, dan ia yang terluas milik Gmail. Wragad tetap hanya memakai perintah baca
// (SK-01 sampai SK-03). openid dan email membuat Google mengirim alamat Gmail-nya lewat id_token,
// jadi Gmail API tidak perlu diaktifkan.
export const GMAIL_SCOPE = 'https://mail.google.com/ openid email'
export const CALLBACK_PATH = '/gmail/callback'

export type GoogleUrls = { auth: string; token: string; revoke: string }
const GOOGLE_URLS: GoogleUrls = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
}
// GOOGLE_BASE_URL hanya untuk uji: server Google tiruan di komputer ini. Alamat lain ditolak, supaya nilai yang
// salah tidak mengirim rahasia klien dan token ke server lain (GC-43). Yang dibandingkan nama host hasil urai,
// bukan potongan teks, jadi 127.0.0.1.contoh.test dan 127.0.0.1@contoh.test tidak lolos.
const THIS_COMPUTER = ['127.0.0.1', 'localhost', '[::1]']
const hostOf = (address: string) => {
  try {
    return new URL(address).hostname
  } catch {
    return ''
  }
}
export function googleUrls(base: string | undefined): GoogleUrls {
  if (!base) return GOOGLE_URLS
  if (!THIS_COMPUTER.includes(hostOf(base))) {
    throw new Error('GOOGLE_BASE_URL is only for tests and must point to this computer (127.0.0.1, localhost, or [::1])')
  }
  return { auth: `${base}/auth`, token: `${base}/token`, revoke: `${base}/revoke` }
}

// Kunci di tabel settings. Kosong berarti tidak ada: tidak ada fungsi hapus di Store.
const CLIENT_ID = 'gmail_client_id'
const CLIENT_SECRET = 'gmail_client_rahasia'
const ADDRESS = 'gmail_alamat'
const REFRESH_TOKEN = 'gmail_token_segar'
const PENDING = 'gmail_masuk_tertunda'

const PENDING_MAX_MS = 10 * 60_000
const REQUEST_TIMEOUT_MS = 15_000

export type GmailStatus = {
  clientId: string
  hasSecret: boolean
  // Terisi hanya kalau alamat dan token sama-sama tersimpan, yaitu sudah tersambung.
  address: string | null
}
export type FinishResult = 'ok' | 'denied' | 'mismatch' | 'failed'

export type GmailConnect = {
  status(): Promise<GmailStatus>
  // Menyimpan klien, menyiapkan satu kali masuk, dan mengembalikan alamat halaman masuk Google.
  begin(redirectUri: string, client: { clientId: string; clientSecret: string }): Promise<string>
  finish(query: { code?: string; state?: string; error?: string }): Promise<FinishResult>
  // revoked false berarti Google tidak terjangkau atau menolak. Data lokal tetap dihapus.
  disconnect(): Promise<{ revoked: boolean }>
  // Sesi surat dengan access token baru. Dipakai penarik.
  open(): Promise<MailSession>
}

type Options = {
  urls?: GoogleUrls
  fetch?: typeof fetch
  now?: () => Date
  // Uji memberi tiruan sesi IMAP di sini.
  openMail?: (config: ImapConfig) => Promise<MailSession>
}

type TokenAnswer = { ok: true; json: Record<string, unknown> } | { ok: false; status: number; error: string }

const base64url = (data: Buffer) => data.toString('base64url')

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// Alamat dari id_token. Token ini datang langsung dari Google ke server lewat TLS, tidak lewat browser,
// jadi tanda tangannya tidak diperiksa (aturan Google untuk kasus ini).
function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null
  try {
    const payload: unknown = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString())
    const email = typeof payload === 'object' && payload !== null ? (payload as { email?: unknown }).email : undefined
    return typeof email === 'string' && email.includes('@') ? email : null
  } catch {
    return null
  }
}

// Alamat kembali untuk Google: alamat yang dipakai membuka aplikasi, dengan localhost ditulis 127.0.0.1.
export function redirectUriFor(requestUrl: string): string {
  const u = new URL(requestUrl)
  const host = u.hostname === 'localhost' ? '127.0.0.1' : u.hostname
  return `${u.protocol}//${host}${u.port ? `:${u.port}` : ''}${CALLBACK_PATH}`
}

export function createGmail(store: Store, options: Options = {}): GmailConnect {
  const urls = options.urls ?? GOOGLE_URLS
  const doFetch = options.fetch ?? fetch
  const now = options.now ?? (() => new Date())
  const openMail = options.openMail ?? ((config: ImapConfig) => openImap(config))
  // state yang sedang atau sudah dipakai. Catatan di database baru dihapus sesudah dibaca, dan di antaranya ada
  // jeda: dua permintaan kembali yang sama persis bisa sama-sama membacanya. Penanda di memori ini menutup jeda itu.
  let claimedState = ''

  const read = async (key: string) => (await store.getSetting(key)) || null

  async function post(url: string, form: Record<string, string>): Promise<Response | null> {
    try {
      return await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(form),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch {
      return null
    }
  }

  // Hanya kode galat Google yang dibawa keluar dari sini. Isi jawabannya bisa memuat token (GC-24).
  async function tokenRequest(form: Record<string, string>): Promise<TokenAnswer> {
    const res = await post(urls.token, form)
    if (!res) return { ok: false, status: 0, error: 'network' }
    let json: Record<string, unknown> = {}
    try {
      const parsed: unknown = await res.json()
      if (typeof parsed === 'object' && parsed !== null) json = parsed as Record<string, unknown>
    } catch {
      // Jawaban sukses yang tidak terbaca (putus di tengah, atau bukan JSON) masalah jaringan, bukan salah pemakai.
      // Jawaban galat yang bukan JSON diperlakukan seperti jawaban kosong, dan dinilai dari kode statusnya.
      if (res.ok) return { ok: false, status: 0, error: 'network' }
    }
    if (res.ok) return { ok: true, json }
    const code = typeof json.error === 'string' && /^[a-z_]{1,40}$/.test(json.error) ? json.error : 'unknown'
    return { ok: false, status: res.status, error: code }
  }

  async function client(): Promise<{ id: string; secret: string } | null> {
    const [id, secret] = await Promise.all([read(CLIENT_ID), read(CLIENT_SECRET)])
    return id && secret ? { id, secret } : null
  }

  async function status(): Promise<GmailStatus> {
    const [clientId, secret, address, token] = await Promise.all([
      read(CLIENT_ID),
      read(CLIENT_SECRET),
      read(ADDRESS),
      read(REFRESH_TOKEN),
    ])
    return { clientId: clientId ?? '', hasSecret: secret !== null, address: address && token ? address : null }
  }

  return {
    status,

    async begin(redirectUri, given) {
      await store.setSetting(CLIENT_ID, given.clientId)
      // Kolom rahasia yang dikosongkan berarti "pakai yang tersimpan".
      if (given.clientSecret) await store.setSetting(CLIENT_SECRET, given.clientSecret)
      const state = base64url(randomBytes(24))
      const verifier = base64url(randomBytes(48))
      await store.setSetting(PENDING, JSON.stringify({ state, verifier, redirectUri, at: now().toISOString() }))
      const url = new URL(urls.auth)
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: given.clientId,
        redirect_uri: redirectUri,
        scope: GMAIL_SCOPE,
        // offline dan consent: tanpa keduanya Google tidak selalu mengirim refresh token.
        access_type: 'offline',
        prompt: 'consent',
        state,
        code_challenge: base64url(createHash('sha256').update(verifier).digest()),
        code_challenge_method: 'S256',
      }).toString()
      return url.toString()
    },

    async finish(query) {
      let pending: { state: string; verifier: string; redirectUri: string; at: string } | null = null
      try {
        const saved = await read(PENDING)
        pending = saved ? JSON.parse(saved) : null
      } catch {
        // Catatan rusak sama dengan tidak ada yang menunggu.
      }
      const fresh = pending !== null && now().getTime() - Date.parse(pending.at) <= PENDING_MAX_MS
      if (!pending || !fresh || !query.state || !sameText(query.state, pending.state) || pending.state === claimedState) {
        return 'mismatch'
      }
      // Sekali pakai: ditandai dulu (tanpa await di antara pemeriksaan dan penanda), lalu dihapus sebelum apa pun
      // dikerjakan, supaya alamat yang sama tidak bisa diulang, juga bukan oleh permintaan yang bersamaan.
      claimedState = pending.state
      await store.setSetting(PENDING, '')
      if (query.error) return 'denied'
      const given = await client()
      if (!query.code || !given) return 'failed'

      const answer = await tokenRequest({
        grant_type: 'authorization_code',
        code: query.code,
        code_verifier: pending.verifier,
        redirect_uri: pending.redirectUri,
        client_id: given.id,
        client_secret: given.secret,
      })
      if (!answer.ok) {
        console.error(`Gmail sign-in failed: Google answered ${answer.error}`)
        return 'failed'
      }
      const refresh = answer.json.refresh_token
      const address = emailFromIdToken(answer.json.id_token)
      if (typeof refresh !== 'string' || !refresh || !address) {
        console.error(`Gmail sign-in failed: Google sent no ${typeof refresh === 'string' && refresh ? 'email address' : 'refresh token'}`)
        return 'failed'
      }
      // Hasil penarikan lama bukan milik sambungan yang baru, jadi dilupakan lebih dulu. Lalu alamat lama dikosongkan,
      // token baru ditulis, dan alamat baru terakhir. Alamat yang terisi selalu berpasangan dengan tokennya, jadi kalau
      // berhenti di tengah yang tertinggal "belum tersambung", bukan alamat baru dengan token akun yang lama (GC-16).
      await forgetLastSync(store)
      await store.setSetting(ADDRESS, '')
      await store.setSetting(REFRESH_TOKEN, refresh)
      await store.setSetting(ADDRESS, address)
      return 'ok'
    },

    async disconnect() {
      const token = await read(REFRESH_TOKEN)
      // Tidak ada token berarti tidak ada yang tersisa di Google, jadi tidak ada yang perlu dicabut.
      let revoked = true
      if (token) {
        const res = await post(urls.revoke, { token })
        revoked = res?.ok === true
      }
      await Promise.all([ADDRESS, REFRESH_TOKEN, PENDING].map((key) => store.setSetting(key, '')))
      return { revoked }
    },

    async open() {
      const [address, token, given] = await Promise.all([read(ADDRESS), read(REFRESH_TOKEN), client()])
      if (!address || !token || !given) throw new Error('Gmail is not connected')
      const answer = await tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: token,
        client_id: given.id,
        client_secret: given.secret,
      })
      if (!answer.ok) {
        // Server Google yang sakit atau jaringan yang putus bukan salah pemakai. Penolakan atas token atau klien iya.
        const transient = answer.status === 0 || answer.status === 429 || answer.status >= 500
        throw new SyncError(transient ? 'koneksi' : 'login', `Google answered ${answer.error}`)
      }
      const accessToken = answer.json.access_token
      if (typeof accessToken !== 'string' || !accessToken) throw new SyncError('login', 'Google sent no access token')
      return openMail({ host: 'imap.gmail.com', port: 993, user: address, accessToken })
    },
  }
}
