import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import type { StoredEmail } from './store.js'
import { readTransactionForm } from './transaksi-form.js'
import { isMonth, monthRange, wibParts } from './waktu.js'
import { messagePage } from './web.js'
import {
  emptyFormValues,
  formValuesOf,
  monthPage,
  type Notice,
  transactionFormPage,
  transactionsPage,
} from './web-transaksi.js'

// Formulir transaksi kecil. Badan di atas ukuran ini pasti bukan dari formulir itu.
export const MAX_FORM_BYTES = 20_000
const RECENT_ON_DASHBOARD = 5

// Rute untuk layar Transaksi dan Bulan ini. Dipanggil sekali dari createApp.
export function transactionRoutes<E extends object>(app: Hono<{ Bindings: E }>, deps: (env: E) => Deps) {
  const monthOf = (c: Context) => {
    const asked = c.req.query('bulan') ?? ''
    return isMonth(asked) ? asked : wibParts(new Date().toISOString()).month
  }
  const idOf = (c: Context) => {
    const id = Number(c.req.param('id'))
    return Number.isInteger(id) && id > 0 ? id : null
  }
  const notFound = (c: Context) =>
    c.html(
      messagePage(
        'Transaksi tidak ditemukan',
        `Tidak ada transaksi dengan nomor "${c.req.param('id')}".`,
        'Mungkin tautannya salah ketik, atau transaksinya sudah dihapus.',
      ),
      404,
    )
  const listUrl = (occurredAt: string, notice: string) => `/transaksi?bulan=${wibParts(occurredAt).month}&${notice}`

  app.use('/transaksi/*', bodyLimit({ maxSize: MAX_FORM_BYTES }))
  app.use('/transaksi', bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.get('/transaksi', async (c) => {
    const month = monthOf(c)
    const { from, to } = monthRange(month)
    const deleted = Number(c.req.query('dihapus'))
    const notice: Notice | undefined =
      c.req.query('tersimpan') !== undefined
        ? { kind: 'tersimpan' }
        : c.req.query('dipulihkan') !== undefined
          ? { kind: 'dipulihkan' }
          : Number.isInteger(deleted) && deleted > 0
            ? { kind: 'dihapus', id: deleted }
            : undefined
    return c.html(transactionsPage({ month, transactions: await deps(c.env).store.listTransactions(from, to), notice }))
  })

  // Email asal untuk transaksi yang dicatat dari halaman email. Email yang sudah Terbaca tidak dipakai lagi.
  const emailFor = async (c: Context, value: unknown): Promise<StoredEmail | null> => {
    const id = Number(value)
    if (!Number.isInteger(id) || id <= 0) return null
    return deps(c.env).store.getEmail(id)
  }

  app.get('/transaksi/baru', async (c) => {
    const email = await emailFor(c, c.req.query('email'))
    const fromEmail = email && email.status !== 'terparse' ? email : null
    return c.html(
      transactionFormPage({
        // Dari email, tanggal dan jamnya diisi waktu email diterima.
        values: emptyFormValues(fromEmail ? fromEmail.receivedAt : new Date().toISOString()),
        errors: {},
        categories: await deps(c.env).store.listCategories(),
        fromEmail: fromEmail ? { id: fromEmail.id, subject: fromEmail.subject } : undefined,
      }),
    )
  })

  app.post('/transaksi', async (c) => {
    const { store } = deps(c.env)
    const categories = await store.listCategories()
    const body = await c.req.parseBody()
    const email = body.email === undefined ? null : await emailFor(c, body.email)
    const fromEmail = email ? { id: email.id, subject: email.subject } : undefined
    const form = readTransactionForm(body, categories)
    if (!form.fields) {
      return c.html(transactionFormPage({ values: form.values, errors: form.errors, categories, fromEmail }), 400)
    }
    const id = await store.addTransaction(
      { ...form.fields, source: 'manual', emailId: email?.id ?? null, dedupKey: email ? `email:${email.id}` : null },
      new Date().toISOString(),
    )
    if (id === null) {
      return c.html(
        transactionFormPage({
          values: form.values,
          errors: {},
          categories,
          fromEmail,
          problem: 'Belum tersimpan. Email ini sudah punya transaksi, jadi tidak bisa dicatat dua kali.',
        }),
        409,
      )
    }
    if (email) await store.setEmailStatus(email.id, 'terparse', 'Dicatat dengan tangan.')
    return c.redirect(listUrl(form.fields.occurredAt, 'tersimpan'), 303)
  })

  app.get('/transaksi/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const transaction = id ? await store.getTransaction(id) : null
    if (!id || !transaction) return notFound(c)
    return c.html(
      transactionFormPage({
        id,
        values: formValuesOf(transaction),
        errors: {},
        categories: await store.listCategories(),
        fromReview: c.req.query('dari') === 'tinjau',
      }),
    )
  })

  app.post('/transaksi/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id || !(await store.getTransaction(id))) return notFound(c)
    const categories = await store.listCategories()
    const body = await c.req.parseBody()
    const fromReview = body.dari === 'tinjau'
    const form = readTransactionForm(body, categories)
    if (!form.fields) {
      return c.html(transactionFormPage({ id, values: form.values, errors: form.errors, categories, fromReview }), 400)
    }
    await store.updateTransaction(id, form.fields)
    return c.redirect(fromReview ? '/tinjau?benar' : listUrl(form.fields.occurredAt, 'tersimpan'), 303)
  })

  // Hapus tidak membuang baris. Baris ditandai, supaya tombol Urungkan bisa mengembalikannya.
  app.post('/transaksi/:id/hapus', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const transaction = id ? await store.getTransaction(id) : null
    if (!id || !transaction) return notFound(c)
    await store.setTransactionDeleted(id, new Date().toISOString())
    const fromReview = (await c.req.parseBody()).dari === 'tinjau'
    return c.redirect(fromReview ? `/tinjau?dihapus=${id}` : listUrl(transaction.occurredAt, `dihapus=${id}`), 303)
  })

  app.post('/transaksi/:id/pulihkan', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id) return notFound(c)
    // Tombol Urungkan yang ditekan dua kali tidak boleh berakhir di halaman 404.
    await store.setTransactionDeleted(id, null)
    const transaction = await store.getTransaction(id)
    if (!transaction) return notFound(c)
    const fromReview = (await c.req.parseBody()).dari === 'tinjau'
    return c.redirect(fromReview ? '/tinjau?dipulihkan' : listUrl(transaction.occurredAt, 'dipulihkan'), 303)
  })

  app.get('/bulan', async (c) => {
    const month = monthOf(c)
    const { from, to } = monthRange(month)
    return c.html(
      monthPage({
        month,
        summary: await deps(c.env).store.summarize(from, to),
        recent: await deps(c.env).store.listTransactions(from, to, RECENT_ON_DASHBOARD),
        owner: await deps(c.env).store.getSetting('nama'),
        waiting: (await deps(c.env).store.listUnconfirmed()).length,
      }),
    )
  })
}
