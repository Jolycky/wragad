import type { Context, Hono } from 'hono'
import { type AiProblem, AiUnavailable, type ReadSummary, readEmail, readPending } from './ai.js'
import type { Deps } from './app.js'
import { messagePage, render } from './web.js'
import { type ReviewNotice, reviewPage } from './web-tinjau.js'

// Hasil baca dibawa lewat alamat sesudah redirect, dalam bentuk "transaksi-bukan-gagal".
const summaryParam = (s: ReadSummary) => `read=${s.added}-${s.skipped}-${s.failed}${s.stopped ? `&stopped=${s.stopped}` : ''}`

function summaryOf(c: Context): ReadSummary | undefined {
  const match = /^(\d+)-(\d+)-(\d+)$/.exec(c.req.query('read') ?? '')
  if (!match) return undefined
  const stopped = c.req.query('stopped')
  return {
    added: Number(match[1]),
    skipped: Number(match[2]),
    failed: Number(match[3]),
    stopped: stopped === 'koneksi' || stopped === 'ditolak' ? (stopped as AiProblem) : null,
  }
}

// Rute untuk layar Tinjau dan pembaca AI. Dipanggil sekali dari createApp.
export function reviewRoutes<E extends object>(app: Hono<{ Bindings: E }>, deps: (env: E) => Deps) {
  const idOf = (c: Context) => {
    const id = Number(c.req.param('id'))
    return Number.isInteger(id) && id > 0 ? id : null
  }

  app.get('/review', async (c) => {
    const { store, ai } = deps(c.env)
    const deleted = Number(c.req.query('deleted'))
    const notice: ReviewNotice | undefined =
      c.req.query('confirmed') !== undefined
        ? { kind: 'confirmed' }
        : c.req.query('restored') !== undefined
          ? { kind: 'restored' }
          : Number.isInteger(deleted) && deleted > 0
            ? { kind: 'deleted', id: deleted }
            : undefined
    const stats = await store.emailStats()
    return render(c, deps(c.env).store, 
      reviewPage({
        unconfirmed: await store.listUnconfirmed(),
        failed: await store.listEmails(50, 'gagal'),
        pending: stats.find((s) => s.status === 'baru')?.count ?? 0,
        aiModel: ai?.model ?? null,
        summary: summaryOf(c),
        notice,
      }),
    )
  })

  app.post('/review/read', async (c) => {
    const { store, ai } = deps(c.env)
    if (!ai) return c.notFound()
    return c.redirect(`/review?${summaryParam(await readPending(store, ai))}`, 303)
  })

  // Tombol "Baca dengan AI" di halaman satu email.
  app.post('/email/:id/read', async (c) => {
    const { store, ai } = deps(c.env)
    const id = idOf(c)
    const email = id ? await store.getEmail(id) : null
    if (!ai || !email) return c.notFound()
    try {
      await readEmail(store, ai, email)
    } catch (err) {
      if (!(err instanceof AiUnavailable)) throw err
      console.error(`AI reader failed (${err.reason}):`, err.message)
      return c.redirect(`/email/${email.id}?ai=${err.reason}`, 303)
    }
    return c.redirect(`/email/${email.id}`, 303)
  })

  app.post('/transactions/:id/confirm', async (c) => {
    const id = idOf(c)
    if (!id || !(await deps(c.env).store.confirmTransaction(id))) {
      return render(c, deps(c.env).store, 
        messagePage(
          'Transaction not found',
          `There is no transaction with ID "${c.req.param('id')}" that can be confirmed.`,
          'The transaction may already have been removed from the queue.',
        ),
        404,
      )
    }
    return c.redirect('/review?confirmed', 303)
  })
}
