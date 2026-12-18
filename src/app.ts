import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import type { AiReader } from './ai.js'
import { ingest, parseIncoming } from './ingest.js'
import type { Metrics } from './metrics.js'
import { loadProviders } from './providers.js'
import { settingsRoutes } from './routes-pengaturan.js'
import { reviewRoutes } from './routes-tinjau.js'
import { transactionRoutes } from './routes-transaksi.js'
import type { Store } from './store.js'
import { readLastSync, type SyncResult } from './sync.js'
import { emailPage, listPage, messagePage } from './web.js'

// Yang dibutuhkan rute dari luar. Diisi oleh pintu masuk (node.ts atau worker.ts),
// jadi rute tidak tahu ia jalan di Docker atau di Cloudflare.
export type Deps = {
  store: Store
  webhookSecret: string | undefined
  // Nama host yang boleh dipakai untuk membuka aplikasi, tanpa port.
  // undefined berarti tidak diperiksa: di Cloudflare, rute domain sudah menyaringnya.
  allowedHosts?: string[]
  // true hanya di mode development: halaman error menampilkan pesan aslinya.
  // Di production pesan itu hanya masuk log, karena bisa memuat nama tabel atau jalur berkas.
  showErrorDetail?: boolean
  // Pintu MCP untuk klien AI. Hanya ada kalau keduanya diisi. Penangannya diberikan dari luar
  // supaya berkas ini, yang juga dipakai di Cloudflare, tidak ikut memuat SDK MCP.
  mcpToken?: string
  mcp?: (request: Request) => Promise<Response>
  // Menarik email dari Gmail. Hanya ada di jalur Node, dan hanya kalau akun Gmail diisi di .env.
  // Tanpa ini tombol tarik tidak tampil dan alamat /sinkron tidak ada.
  sync?: () => Promise<SyncResult>
  // Pembaca AI. Hanya ada kalau AI_BASE_URL dan AI_MODEL diisi di .env. Tanpa ini layar Tinjau tetap jalan,
  // tanpa tombol baca.
  ai?: AiReader
  // Hitungan untuk Prometheus. Kalau tidak diisi, alamat /metrics tidak ada.
  // Di Cloudflare tidak diisi: hitungan di memori tidak bertahan di sana.
  metrics?: Metrics
}

// Badan permintaan webhook di atas ukuran ini ditolak sebelum dibaca.
const MAX_WEBHOOK_BYTES = 5_000_000
// Permintaan MCP berisi nama alat dan beberapa isian pendek. Satu megabyte sudah sangat longgar.
const MAX_MCP_BYTES = 1_000_000

// `deps` menerima env milik permintaan. Di Workers database datang dari sana.
// Di Node env tidak dipakai, karena database sudah dibuka saat mulai.
export function createApp<E extends object>(deps: (env: E) => Deps) {
  const app = new Hono<{ Bindings: E }>()

  // Dipasang paling awal supaya permintaan yang ditolak (403) dan yang gagal (500) ikut terhitung.
  // Permintaan ke /metrics sendiri tidak dihitung: Prometheus mengambilnya tiap beberapa detik,
  // dan itu akan menenggelamkan angka pemakaian yang sebenarnya.
  app.use(async (c, next) => {
    await next()
    if (new URL(c.req.url).pathname !== '/metrics') deps(c.env).metrics?.countRequest(c.res.status)
  })

  // Tanpa login, penjaganya adalah "hanya bisa dibuka dari komputer ini".
  // Situs jahat bisa mengarahkan namanya sendiri ke 127.0.0.1 (DNS rebinding),
  // tetapi browser tetap mengirim nama situs itu di header Host. Jadi nama asing ditolak.
  app.use(async (c, next) => {
    const allowed = deps(c.env).allowedHosts
    if (allowed && !allowed.includes(new URL(c.req.url).hostname)) {
      return c.text('Nama host ini tidak dikenal. Buka aplikasi lewat http://localhost.', 403)
    }
    await next()
  })

  // Lapis kedua kalau escaping suatu saat terlewat: browser dilarang menjalankan
  // skrip apa pun, memuat sumber dari luar, atau menampilkan halaman ini di dalam bingkai.
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'none'"],
        styleSrc: ["'unsafe-inline'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      xFrameOptions: 'DENY',
    }),
  )

  // Formulir hanya diterima dari halaman aplikasi ini sendiri. Tanpa ini, situs lain yang sedang
  // kamu buka bisa mengirim formulir ke Wragad lewat browsermu (CSRF) dan mencatat transaksi palsu.
  // Yang diperiksa: header Origin atau Sec-Fetch-Site, yang diisi browser dan tidak bisa dipalsukan situs.
  app.use(csrf())

  // Dipakai untuk memastikan aplikasi jalan.
  app.get('/sehat', (c) => c.text('hidup'))

  // Dibaca Prometheus. Tanpa secret, karena penjaganya sama dengan halaman lain:
  // hanya bisa dibuka dari komputer ini, dan isinya hanya jumlah.
  app.get('/metrics', (c) => {
    const { metrics } = deps(c.env)
    return metrics ? c.text(metrics.render()) : c.notFound()
  })

  app.get('/', async (c) => {
    const { store, sync } = deps(c.env)
    // Tanpa penarik (misalnya di Cloudflare) kabarnya tidak tampil, jadi tidak perlu dibaca.
    const last = sync ? await readLastSync(store) : null
    return c.html(listPage(await store.listEmails(), { enabled: sync !== undefined, last }))
  })

  // Tombol "Tarik email sekarang". Hasilnya disimpan penarik, lalu halaman daftar menampilkannya.
  app.post('/sinkron', async (c) => {
    const { sync } = deps(c.env)
    if (!sync) return c.notFound()
    await sync()
    return c.redirect('/', 303)
  })

  app.get('/email/:id', async (c) => {
    const id = Number(c.req.param('id'))
    const email = Number.isInteger(id) && id > 0 ? await deps(c.env).store.getEmail(id) : null
    if (!email) {
      return c.html(
        messagePage(
          'Email tidak ditemukan',
          `Tidak ada email dengan nomor "${c.req.param('id')}".`,
          'Mungkin tautannya salah ketik, atau datanya sudah dihapus.',
        ),
        404,
      )
    }
    const problem = c.req.query('ai')
    return c.html(
      emailPage(email, {
        aiEnabled: deps(c.env).ai !== undefined,
        aiProblem: problem === 'koneksi' || problem === 'ditolak' ? problem : undefined,
      }),
    )
  })

  transactionRoutes(app, deps)
  reviewRoutes(app, deps)
  settingsRoutes(app, deps)

  // Pintu MCP. Tanpa token yang cocok tidak ada yang bisa membaca atau mencatat lewat sini.
  app.use(
    '/mcp',
    bodyLimit({ maxSize: MAX_MCP_BYTES, onError: (c) => c.json({ error: 'badan permintaan lebih dari 1 MB' }, 413) }),
  )
  app.all('/mcp', async (c) => {
    const { mcp, mcpToken } = deps(c.env)
    if (!mcp || !mcpToken) return c.notFound()
    const given = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await secretMatches(given, mcpToken))) return c.json({ error: 'token salah atau tidak ada' }, 401)
    return mcp(c.req.raw)
  })

  // Pintu email untuk sistem lain dan untuk uji dengan curl. Dijaga secret.
  app.use(
    '/webhooks/*',
    bodyLimit({
      maxSize: MAX_WEBHOOK_BYTES,
      onError: (c) => c.json({ error: 'badan permintaan lebih dari 5 MB' }, 413),
    }),
  )
  app.post('/webhooks/email', async (c) => {
    const { store, webhookSecret, metrics } = deps(c.env)
    const given = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await secretMatches(given, webhookSecret))) {
      return c.json({ error: 'secret salah atau tidak ada' }, 401)
    }

    const body = await c.req.json().catch(() => null)
    const email = parseIncoming(body)
    if (!email) {
      return c.json({ error: 'butuh JSON dengan messageId dan from, kolom lain berupa teks' }, 400)
    }

    const status = await ingest(store, email, await loadProviders(store))
    metrics?.countEmail(status)
    return c.json({ status })
  })

  app.notFound((c) =>
    c.html(
      messagePage(
        'Halaman tidak ditemukan',
        `Tidak ada halaman di alamat ${new URL(c.req.url).pathname}.`,
        'Periksa lagi alamatnya.',
      ),
      404,
    ),
  )

  app.onError((err, c) => {
    // Penolakan yang disengaja (formulir dari situs lain, badan terlalu besar) bukan kerusakan.
    if (err instanceof HTTPException && err.status < 500) {
      return c.html(
        messagePage(
          'Permintaan ditolak',
          'Formulir ini tidak dikirim dari halaman Wragad, atau isinya terlalu besar.',
          'Buka lagi halamannya dari menu, lalu kirim ulang.',
        ),
        err.status,
      )
    }
    console.error(err)
    if (new URL(c.req.url).pathname.startsWith('/webhooks/')) {
      return c.json({ error: 'gagal menyimpan email' }, 500)
    }
    const what = deps(c.env).showErrorDetail
      ? `Database tidak menjawab seperti yang diharapkan: ${err.message}`
      : 'Aplikasi gagal mengambil data. Rinciannya tercatat di log aplikasi.'
    return c.html(
      messagePage(
        'Halaman gagal dimuat',
        what,
        'Coba muat ulang. Kalau tetap gagal, kemungkinan migrasi belum dijalankan.',
        true,
      ),
      500,
    )
  })

  return app
}

// Membandingkan lewat hash supaya lama pembandingan tidak membocorkan isi secret.
// Kalau secret belum dipasang, semua permintaan ditolak.
async function secretMatches(given: string, expected: string | undefined): Promise<boolean> {
  if (!expected || !given) return false
  const enc = new TextEncoder()
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ])
  // Dua hash sama panjang, jadi lama pembandingan tidak bergantung pada isinya.
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}
