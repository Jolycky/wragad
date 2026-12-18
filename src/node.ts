// Pintu masuk untuk Docker dan laptop. Untuk Cloudflare lihat worker.ts.
import { serve } from '@hono/node-server'
import { createAiReader, readPending } from './ai.js'
import { createApp } from './app.js'
import { openImap } from './imap.js'
import { handleMcp } from './mcp.js'
import { createMetrics } from './metrics.js'
import { sqliteStore } from './store-sqlite.js'
import { createSync } from './sync.js'

// Semua pengaturan dari environment dibaca di sini, sekali, saat mulai.
// Dua mode: development (di laptop, lewat npm run dev) dan production (Docker).
// Kalau NODE_ENV tidak diisi, dianggap production: bawaan yang lebih tertutup.
const mode = process.env.NODE_ENV === 'development' ? 'development' : 'production'
const port = Number(process.env.PORT ?? 8787)
// Bawaan 127.0.0.1: tanpa login, halaman tidak boleh terlihat dari jaringan.
const hostname = process.env.HOST ?? '127.0.0.1'
const dbPath = process.env.DB_PATH ?? './data/wragad.db'
const webhookSecret = process.env.WEBHOOK_SECRET || undefined
// Token MCP membuka pintu yang bisa membaca isi email dan mencatat transaksi, jadi yang pendek ditolak.
const MIN_MCP_TOKEN = 32
const mcpTokenGiven = process.env.MCP_TOKEN ?? ''
const mcpToken = mcpTokenGiven.length >= MIN_MCP_TOKEN ? mcpTokenGiven : undefined
// Penarik Gmail. Hanya jalan kalau alamat dan app password diisi. Google menampilkan app password
// dengan spasi di tiap empat huruf, jadi spasinya dibuang.
const gmailUser = (process.env.GMAIL_USER ?? '').trim()
const gmailPassword = (process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s/g, '')
const imapHost = process.env.IMAP_HOST || 'imap.gmail.com'
// Angka dari environment. Yang kosong, bukan angka, atau di bawah batas diganti bawaannya.
function numberFrom(value: string | undefined, fallback: number, min: number): number {
  const n = Number(value)
  return value !== undefined && value.trim() !== '' && Number.isFinite(n) && n >= min ? n : fallback
}
const imapPort = numberFrom(process.env.IMAP_PORT, 993, 1)
// Seberapa jauh ke belakang email dicari, dan jeda penarikan otomatis. Jeda 0 berarti hanya lewat tombol.
const syncSinceDays = numberFrom(process.env.SYNC_SINCE_DAYS, 30, 1)
// Paling lama sehari. Pewaktu Node hanya menampung sekitar 24 hari dalam milidetik, dan di atas itu
// ia diam-diam menjadi 1 milidetik.
const MAX_INTERVAL_MINUTES = 1440
const syncIntervalMinutes = Math.min(numberFrom(process.env.SYNC_INTERVAL_MINUTES, 15, 0), MAX_INTERVAL_MINUTES)
// Pembaca AI. Mati kecuali alamat dan nama model diisi. Kunci boleh kosong untuk Ollama di komputer sendiri.
const aiBaseUrl = (process.env.AI_BASE_URL ?? '').trim()
const aiModel = (process.env.AI_MODEL ?? '').trim()
const aiApiKey = (process.env.AI_API_KEY ?? '').trim() || undefined
// Nama host yang diterima. Tambah lewat ALLOWED_HOSTS kalau aplikasi dibuka dengan nama lain.
const allowedHosts = [
  'localhost',
  '127.0.0.1',
  '[::1]',
  ...(process.env.ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
]

const store = sqliteStore(dbPath, './migrations')
const metrics = createMetrics()
const sync =
  gmailUser && gmailPassword
    ? createSync(
        store,
        () => openImap({ host: imapHost, port: imapPort, user: gmailUser, password: gmailPassword }),
        { sinceDays: syncSinceDays },
      )
    : undefined
const ai = aiBaseUrl && aiModel ? createAiReader({ baseUrl: aiBaseUrl, apiKey: aiApiKey, model: aiModel }) : undefined
const app = createApp(() => ({
  store,
  webhookSecret,
  allowedHosts,
  showErrorDetail: mode === 'development',
  metrics,
  mcpToken,
  mcp: (request) => handleMcp(store, request),
  sync,
  ai,
}))

const server = serve({ fetch: app.fetch, port, hostname }, () => {
  console.log(`Wragad (${mode}) running at http://${hostname}:${port}, database at ${dbPath}`)
  if (!webhookSecret) console.log('WEBHOOK_SECRET is empty: the webhook rejects every request')
  if (!mcpTokenGiven) console.log('MCP_TOKEN is empty: the MCP endpoint is closed')
  else if (!mcpToken) console.log(`MCP_TOKEN is shorter than ${MIN_MCP_TOKEN} characters: the MCP endpoint is closed`)
  if (!sync) console.log('GMAIL_USER or GMAIL_APP_PASSWORD is empty: emails are not pulled from Gmail')
  else if (syncIntervalMinutes > 0) console.log(`Pulling emails from ${imapHost} every ${syncIntervalMinutes} minutes`)
  else console.log('SYNC_INTERVAL_MINUTES is 0: emails are pulled only with the button on the Inbox page')
  // Alamatnya ditampilkan supaya jelas ke mana isi email dikirim. Kuncinya tidak pernah ditampilkan.
  if (ai) console.log(`AI reader on: model ${aiModel} at ${aiBaseUrl}`)
  else console.log('AI_BASE_URL or AI_MODEL is empty: the AI reader is off')
})

// Penarikan otomatis: sekali saat mulai, lalu tiap jeda. Kegagalannya dicatat penarik dan tampil di halaman.
// unref supaya pewaktu ini tidak menahan aplikasi saat dimatikan.
if (sync && syncIntervalMinutes > 0) {
  // Penarik dan pembaca menangkap kegagalan menghubungi server sendiri. Yang sampai ke sini hanya kegagalan
  // menyimpan hasilnya, dan itu tidak boleh menjatuhkan aplikasi.
  // Sesudah menarik, email baru langsung dibaca AI kalau AI dinyalakan. Hasilnya menunggu di layar Tinjau.
  const pull = () =>
    sync()
      .then(() => (ai ? readPending(store, ai) : undefined))
      .catch((err) => console.error('Automatic pull or read failed:', err))
  void pull()
  setInterval(pull, syncIntervalMinutes * 60_000).unref()
}

// docker stop mengirim SIGTERM. Tanpa ini container baru mati setelah 10 detik.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
