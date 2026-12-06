import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import { ingest, parseIncoming } from './ingest.js'
import type { Store } from './store.js'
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
}

// Badan permintaan webhook di atas ukuran ini ditolak sebelum dibaca.
const MAX_WEBHOOK_BYTES = 5_000_000

// `deps` menerima env milik permintaan. Di Workers database datang dari sana.
// Di Node env tidak dipakai, karena database sudah dibuka saat mulai.
export function createApp<E extends object>(deps: (env: E) => Deps) {
  const app = new Hono<{ Bindings: E }>()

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

  // Dipakai untuk memastikan aplikasi jalan.
  app.get('/sehat', (c) => c.text('hidup'))

  app.get('/', async (c) => c.html(listPage(await deps(c.env).store.listEmails())))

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
    return c.html(emailPage(email))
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
    const { store, webhookSecret } = deps(c.env)
    const given = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await secretMatches(given, webhookSecret))) {
      return c.json({ error: 'secret salah atau tidak ada' }, 401)
    }

    const body = await c.req.json().catch(() => null)
    const email = parseIncoming(body)
    if (!email) {
      return c.json({ error: 'butuh JSON dengan messageId dan from, kolom lain berupa teks' }, 400)
    }

    return c.json({ status: await ingest(store, email) })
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
