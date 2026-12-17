// Pintu masuk untuk Docker dan laptop. Untuk Cloudflare lihat worker.ts.
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { handleMcp } from './mcp.js'
import { createMetrics } from './metrics.js'
import { sqliteStore } from './store-sqlite.js'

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
// Nama host yang diterima. Tambah lewat ALLOWED_HOSTS kalau aplikasi dibuka dengan nama lain.
const allowedHosts = [
  'localhost',
  '127.0.0.1',
  '[::1]',
  ...(process.env.ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
]

const store = sqliteStore(dbPath, './migrations')
const metrics = createMetrics()
const app = createApp(() => ({
  store,
  webhookSecret,
  allowedHosts,
  showErrorDetail: mode === 'development',
  metrics,
  mcpToken,
  mcp: (request) => handleMcp(store, request),
}))

const server = serve({ fetch: app.fetch, port, hostname }, () => {
  console.log(`Wragad (${mode}) jalan di http://${hostname}:${port}, database di ${dbPath}`)
  if (!webhookSecret) console.log('WEBHOOK_SECRET kosong: pintu webhook menolak semua permintaan')
  if (!mcpTokenGiven) console.log('MCP_TOKEN kosong: pintu MCP tidak dibuka')
  else if (!mcpToken) console.log(`MCP_TOKEN lebih pendek dari ${MIN_MCP_TOKEN} huruf: pintu MCP tidak dibuka`)
})

// docker stop mengirim SIGTERM. Tanpa ini container baru mati setelah 10 detik.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
