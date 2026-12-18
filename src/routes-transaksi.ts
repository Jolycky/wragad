import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import type { Store, StoredEmail } from './store.js'
import { readTransactionForm } from './transaksi-form.js'
import { isMonth, monthRange, wibParts } from './waktu.js'
import { messagePage, morePage, render } from './web.js'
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

// Nama akun yang sudah diatur, untuk saran di isian "Paid with" (AK-14).
const accountNames = async (store: Store) => (await store.listAccounts()).map((a) => a.name)

// Rute untuk layar Transaksi dan Bulan ini. Dipanggil sekali dari createApp.
export function transactionRoutes<E extends object>(app: Hono<{ Bindings: E }>, deps: (env: E) => Deps) {
  const monthOf = (c: Context) => {
    const asked = c.req.query('month') ?? ''
    return isMonth(asked) ? asked : wibParts(new Date().toISOString()).month
  }
  const idOf = (c: Context) => {
    const id = Number(c.req.param('id'))
    return Number.isInteger(id) && id > 0 ? id : null
  }
  const notFound = (c: Context) =>
    render(c, deps(c.env).store,
      messagePage(
        'Transaction not found',
        `There is no transaction with ID "${c.req.param('id')}".`,
        'The link may have a typo, or the transaction has been deleted.',
      ),
      404,
    )
  const listUrl = (occurredAt: string, notice: string) => `/transactions?month=${wibParts(occurredAt).month}&${notice}`

  app.use('/transactions/*', bodyLimit({ maxSize: MAX_FORM_BYTES }))
  app.use('/transactions', bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.get('/transactions', async (c) => {
    const month = monthOf(c)
    const { from, to } = monthRange(month)
    const deleted = Number(c.req.query('deleted'))
    const notice: Notice | undefined =
      c.req.query('saved') !== undefined
        ? { kind: 'saved' }
        : c.req.query('restored') !== undefined
          ? { kind: 'restored' }
          : Number.isInteger(deleted) && deleted > 0
            ? { kind: 'deleted', id: deleted }
            : undefined
    return render(c, deps(c.env).store, transactionsPage({ month, transactions: await deps(c.env).store.listTransactions(from, to), notice }))
  })

  // Email asal untuk transaksi yang dicatat dari halaman email. Email yang sudah Terbaca tidak dipakai lagi.
  const emailFor = async (c: Context, value: unknown): Promise<StoredEmail | null> => {
    const id = Number(value)
    if (!Number.isInteger(id) || id <= 0) return null
    return deps(c.env).store.getEmail(id)
  }

  app.get('/transactions/new', async (c) => {
    const email = await emailFor(c, c.req.query('email'))
    const fromEmail = email && email.status !== 'terparse' ? email : null
    return render(c, deps(c.env).store,
      transactionFormPage({
        // Dari email, tanggal dan jamnya diisi waktu email diterima.
        values: emptyFormValues(fromEmail ? fromEmail.receivedAt : new Date().toISOString()),
        errors: {},
        categories: await deps(c.env).store.listCategories(),
        accounts: await accountNames(deps(c.env).store),
        fromEmail: fromEmail ? { id: fromEmail.id, subject: fromEmail.subject } : undefined,
      }),
    )
  })

  app.post('/transactions', async (c) => {
    const { store } = deps(c.env)
    const categories = await store.listCategories()
    const accounts = await accountNames(store)
    const body = await c.req.parseBody()
    const email = body.email === undefined ? null : await emailFor(c, body.email)
    const fromEmail = email ? { id: email.id, subject: email.subject } : undefined
    const form = readTransactionForm(body, categories)
    if (!form.fields) {
      return render(c, deps(c.env).store, transactionFormPage({ values: form.values, errors: form.errors, categories, accounts, fromEmail }), 400)
    }
    const id = await store.addTransaction(
      { ...form.fields, source: 'manual', emailId: email?.id ?? null, dedupKey: email ? `email:${email.id}` : null },
      new Date().toISOString(),
    )
    if (id === null) {
      return render(c, deps(c.env).store,
        transactionFormPage({
          values: form.values,
          errors: {},
          categories,
          accounts,
          fromEmail,
          problem: 'Not saved. This email already has a transaction, so it cannot be recorded twice.',
        }),
        409,
      )
    }
    if (email) await store.setEmailStatus(email.id, 'terparse', 'Recorded by hand.')
    return c.redirect(listUrl(form.fields.occurredAt, 'saved'), 303)
  })

  app.get('/transactions/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const transaction = id ? await store.getTransaction(id) : null
    if (!id || !transaction) return notFound(c)
    return render(c, deps(c.env).store,
      transactionFormPage({
        id,
        values: formValuesOf(transaction),
        errors: {},
        categories: await store.listCategories(),
        accounts: await accountNames(store),
        fromReview: c.req.query('from') === 'review',
      }),
    )
  })

  app.post('/transactions/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id || !(await store.getTransaction(id))) return notFound(c)
    const categories = await store.listCategories()
    const accounts = await accountNames(store)
    const body = await c.req.parseBody()
    const fromReview = body.from === 'review'
    const form = readTransactionForm(body, categories)
    if (!form.fields) {
      return render(c, deps(c.env).store, transactionFormPage({ id, values: form.values, errors: form.errors, categories, accounts, fromReview }), 400)
    }
    await store.updateTransaction(id, form.fields)
    return c.redirect(fromReview ? '/review?confirmed' : listUrl(form.fields.occurredAt, 'saved'), 303)
  })

  // Hapus tidak membuang baris. Baris ditandai, supaya tombol Urungkan bisa mengembalikannya.
  app.post('/transactions/:id/delete', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const transaction = id ? await store.getTransaction(id) : null
    if (!id || !transaction) return notFound(c)
    await store.setTransactionDeleted(id, new Date().toISOString())
    const fromReview = (await c.req.parseBody()).from === 'review'
    return c.redirect(fromReview ? `/review?deleted=${id}` : listUrl(transaction.occurredAt, `deleted=${id}`), 303)
  })

  app.post('/transactions/:id/restore', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id) return notFound(c)
    // Tombol Urungkan yang ditekan dua kali tidak boleh berakhir di halaman 404.
    await store.setTransactionDeleted(id, null)
    const transaction = await store.getTransaction(id)
    if (!transaction) return notFound(c)
    const fromReview = (await c.req.parseBody()).from === 'review'
    return c.redirect(fromReview ? '/review?restored' : listUrl(transaction.occurredAt, 'restored'), 303)
  })

  // Ringkasan adalah halaman depan. Alamat lamanya tetap diarahkan ke sini, dengan bulan yang sama.
  app.get('/overview', (c) => {
    const month = c.req.query('month')
    return c.redirect(month ? `/?month=${encodeURIComponent(month)}` : '/', 301)
  })

  app.get('/more', (c) => render(c, deps(c.env).store, morePage()))

  app.get('/', async (c) => {
    const month = monthOf(c)
    const { from, to } = monthRange(month)
    return render(c, deps(c.env).store,
      monthPage({
        month,
        summary: await deps(c.env).store.summarize(from, to),
        recent: await deps(c.env).store.listTransactions(from, to, RECENT_ON_DASHBOARD),
        owner: await deps(c.env).store.getSetting('nama'),
        waiting: await deps(c.env).store.countUnconfirmed(),
      }),
    )
  })
}
