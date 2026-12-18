import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { setCookie } from 'hono/cookie'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import type { AiReader } from './ai.js'
import type { GmailConnect } from './gmail.js'
import { ingest, parseIncoming } from './ingest.js'
import type { Metrics } from './metrics.js'
import { loadProviders } from './providers.js'
import { accountRoutes } from './routes-akun.js'
import { budgetRoutes } from './routes-anggaran.js'
import { settingsRoutes } from './routes-pengaturan.js'
import { reviewRoutes } from './routes-tinjau.js'
import { MAX_FORM_BYTES, transactionRoutes } from './routes-transaksi.js'
import type { Store } from './store.js'
import { readLastSync, type SyncResult } from './sync.js'
import { emailPage, listPage, messagePage, parseTheme, render, safeBack } from './web.js'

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
  // Menarik email dari Gmail. Hanya ada di jalur Node, dan hanya terpakai kalau Gmail sudah disambungkan.
  // Tanpa ini tombol tarik tidak tampil dan alamat /sync tidak ada.
  sync?: () => Promise<SyncResult>
  // Sambungan Gmail lewat login Google: kartu di Settings dan tiga alamat /gmail/*. Hanya ada di jalur Node.
  gmail?: GmailConnect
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
      return c.text('This host name is not recognized. Open the app at http://localhost.', 403)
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
        // accounts.google.com: Chrome menerapkan form-action juga pada pengalihan sesudah formulir dikirim,
        // dan tombol Connect Gmail berakhir di halaman masuk Google.
        formAction: ["'self'", 'https://accounts.google.com'],
        frameAncestors: ["'none'"],
      },
      xFrameOptions: 'DENY',
    }),
  )

  // Formulir hanya diterima dari halaman aplikasi ini sendiri. Tanpa ini, situs lain yang sedang
  // kamu buka bisa mengirim formulir ke Wragad lewat browsermu (CSRF) dan mencatat transaksi palsu.
  // Yang diperiksa: header Origin atau Sec-Fetch-Site, yang diisi browser dan tidak bisa dipalsukan situs.
  app.use(csrf())

  // Tombol Light/Dark. Pilihannya hanya cookie di browser ini, bukan data pengguna, jadi tidak masuk database.
  // Nilai selain light dan dark diabaikan. Tujuan kembali dibatasi ke jalur di aplikasi ini.
  app.use('/theme', bodyLimit({ maxSize: MAX_FORM_BYTES }))
  app.post('/theme', async (c) => {
    const body = await c.req.parseBody()
    const mode = parseTheme(typeof body.mode === 'string' ? body.mode : undefined)
    if (mode) setCookie(c, 'theme', mode, { path: '/', maxAge: 31_536_000, sameSite: 'Lax', httpOnly: true })
    return c.redirect(safeBack(body.back), 303)
  })

  // Dipakai untuk memastikan aplikasi jalan.
  app.get('/sehat', (c) => c.text('hidup'))

  // Dibaca Prometheus. Tanpa secret, karena penjaganya sama dengan halaman lain:
  // hanya bisa dibuka dari komputer ini, dan isinya hanya jumlah.
  app.get('/metrics', (c) => {
    const { metrics } = deps(c.env)
    return metrics ? c.text(metrics.render()) : c.notFound()
  })

  // Penarik hanya berlaku kalau ada dan, di jalur Node, Gmail sudah disambungkan (GC-17).
  const canSync = async (d: Deps) => d.sync !== undefined && (!d.gmail || (await d.gmail.status()).address !== null)

  app.get('/inbox', async (c) => {
    const d = deps(c.env)
    const enabled = await canSync(d)
    // Tanpa penarik (misalnya di Cloudflare) kabarnya tidak tampil, jadi tidak perlu dibaca.
    const last = enabled ? await readLastSync(d.store) : null
    return render(c, d.store, listPage(await d.store.listEmails(), { enabled, last, canConnect: d.gmail !== undefined }))
  })

  // Tombol "Tarik email sekarang". Hasilnya disimpan penarik, lalu halaman daftar menampilkannya.
  app.post('/sync', async (c) => {
    const d = deps(c.env)
    if (!d.sync || !(await canSync(d))) return c.notFound()
    await d.sync()
    return c.redirect('/inbox', 303)
  })

  app.get('/email/:id', async (c) => {
    const id = Number(c.req.param('id'))
    const email = Number.isInteger(id) && id > 0 ? await deps(c.env).store.getEmail(id) : null
    if (!email) {
      return render(c, deps(c.env).store,
        messagePage(
          'Email not found',
          `There is no email with ID "${c.req.param('id')}".`,
          'The link may have a typo, or the data has been deleted.',
        ),
        404,
      )
    }
    const problem = c.req.query('ai')
    return render(c, deps(c.env).store,
      emailPage(email, {
        aiEnabled: deps(c.env).ai !== undefined,
        aiProblem: problem === 'koneksi' || problem === 'ditolak' ? problem : undefined,
      }),
    )
  })

  transactionRoutes(app, deps)
  reviewRoutes(app, deps)
  settingsRoutes(app, deps)
  accountRoutes(app, deps)
  budgetRoutes(app, deps)

  // Pintu MCP. Tanpa token yang cocok tidak ada yang bisa membaca atau mencatat lewat sini.
  app.use(
    '/mcp',
    bodyLimit({ maxSize: MAX_MCP_BYTES, onError: (c) => c.json({ error: 'request body is larger than 1 MB' }, 413) }),
  )
  app.all('/mcp', async (c) => {
    const { mcp, mcpToken } = deps(c.env)
    if (!mcp || !mcpToken) return c.notFound()
    const given = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await secretMatches(given, mcpToken))) return c.json({ error: 'token is wrong or missing' }, 401)
    return mcp(c.req.raw)
  })

  // Pintu email untuk sistem lain dan untuk uji dengan curl. Dijaga secret.
  app.use(
    '/webhooks/*',
    bodyLimit({
      maxSize: MAX_WEBHOOK_BYTES,
      onError: (c) => c.json({ error: 'request body is larger than 5 MB' }, 413),
    }),
  )
  app.post('/webhooks/email', async (c) => {
    const { store, webhookSecret, metrics } = deps(c.env)
    const given = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await secretMatches(given, webhookSecret))) {
      return c.json({ error: 'secret is wrong or missing' }, 401)
    }

    const body = await c.req.json().catch(() => null)
    const email = parseIncoming(body)
    if (!email) {
      return c.json({ error: 'needs JSON with messageId and from; any other fields must be text' }, 400)
    }

    const status = await ingest(store, email, await loadProviders(store))
    metrics?.countEmail(status)
    return c.json({ status })
  })

  app.notFound((c) =>
    render(c, null,
      messagePage(
        'Page not found',
        `There is no page at ${new URL(c.req.url).pathname}.`,
        'Check the address and try again.',
      ),
      404,
    ),
  )

  app.onError((err, c) => {
    // Penolakan yang disengaja (formulir dari situs lain, badan terlalu besar) bukan kerusakan.
    if (err instanceof HTTPException && err.status < 500) {
      return render(c, null,
        messagePage(
          'Request rejected',
          'This form was not sent from a Wragad page, or its content is too large.',
          'Open the page again from the menu, then send the form again.',
        ),
        err.status,
      )
    }
    console.error(err)
    if (new URL(c.req.url).pathname.startsWith('/webhooks/')) {
      return c.json({ error: 'failed to save the email' }, 500)
    }
    const what = deps(c.env).showErrorDetail
      ? `The database did not respond as expected: ${err.message}`
      : 'The app could not fetch data. The details are in the app log.'
    return render(c, null,
      messagePage(
        'The page could not load',
        what,
        'Try reloading. If it still fails, the migrations have probably not been run.',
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
