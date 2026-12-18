import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import { formatRupiah, parseRupiah } from './money.js'
import { DISMISSED_SETTING, dismiss, noticeState } from './notifikasi.js'
import { MAX_FORM_BYTES } from './routes-transaksi.js'
import type { Store } from './store.js'
import { messagePage, render, safeBack } from './web.js'
import { type BudgetFormErrors, budgetFormPage, budgetsPage, notificationsPage } from './web-anggaran.js'
import { isMonth, monthRange, wibParts } from './waktu.js'

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const AMOUNT_ERROR = 'Write a whole number of rupiah above zero, like 1.500.000, without commas.'

// Anggaran bulan ini, untuk mencari satu anggaran menurut ID beserta yang sudah terpakai.
async function budgetsThisMonth(store: Store) {
  const { from, to } = monthRange(wibParts(new Date().toISOString()).month)
  return store.listBudgets(from, to)
}

// Rute Budgets dan Notifications (docs/19-spec-budgets-notifications.md). Dipanggil sekali dari createApp.
export function budgetRoutes<E extends object>(app: Hono<{ Bindings: E }>, deps: (env: E) => Deps) {
  const idOf = (c: Context) => {
    const id = Number(c.req.param('id'))
    return Number.isInteger(id) && id > 0 ? id : null
  }
  const notFound = (c: Context) =>
    render(
      c,
      deps(c.env).store,
      messagePage('Budget not found', `There is no budget with ID "${c.req.param('id')}".`, 'It may have been removed.'),
      404,
    )
  // Kategori yang belum punya anggaran, untuk pilihan di formulir tambah.
  const freeCategories = async (store: Store) => {
    const [categories, budgets] = await Promise.all([store.listCategories(), budgetsThisMonth(store)])
    return categories.filter((k) => !budgets.some((b) => b.categoryId === k.id))
  }

  for (const path of ['/budgets', '/budgets/*', '/notifications/*']) app.use(path, bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.get('/budgets', async (c) => {
    const { store } = deps(c.env)
    const now = wibParts(new Date().toISOString())
    const asked = c.req.query('month') ?? ''
    const month = isMonth(asked) && asked <= now.month ? asked : now.month
    const { from, to } = monthRange(month)
    const notice = c.req.query('saved') !== undefined ? 'Budget saved.' : c.req.query('removed') !== undefined ? 'Budget removed.' : undefined
    return render(
      c,
      store,
      budgetsPage({
        month,
        today: month === now.month ? now.date : null,
        budgets: await store.listBudgets(from, to),
        categories: await store.listCategories(),
        notice,
      }),
    )
  })

  app.get('/budgets/new', async (c) => {
    const { store } = deps(c.env)
    return render(c, store, budgetFormPage({ categories: await freeCategories(store), values: { kategori_id: '', jumlah: '' }, errors: {} }))
  })

  app.post('/budgets', async (c) => {
    const { store } = deps(c.env)
    const body = await c.req.parseBody()
    const values = { kategori_id: text(body.kategori_id), jumlah: text(body.jumlah) }
    const errors: BudgetFormErrors = {}
    const categories = await freeCategories(store)
    const categoryId = Number(values.kategori_id)
    if (!categories.some((k) => k.id === categoryId)) errors.kategori_id = 'Pick one of the categories in the list.'
    const amount = parseRupiah(values.jumlah)
    if (amount === null) errors.jumlah = AMOUNT_ERROR
    if (Object.keys(errors).length === 0 && amount !== null) {
      if (await store.addBudget(categoryId, amount, new Date().toISOString())) return c.redirect('/budgets?saved', 303)
      errors.kategori_id = 'That category already has a budget.'
    }
    return render(c, store, budgetFormPage({ categories, values, errors }), 400)
  })

  app.get('/budgets/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const budget = (await budgetsThisMonth(store)).find((b) => b.id === id)
    if (!budget) return notFound(c)
    const values = { kategori_id: String(budget.categoryId), jumlah: formatRupiah(budget.amount).replace('Rp', '') }
    return render(c, store, budgetFormPage({ budget, categories: [], values, errors: {} }))
  })

  app.post('/budgets/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const budget = (await budgetsThisMonth(store)).find((b) => b.id === id)
    if (!budget) return notFound(c)
    const values = { kategori_id: String(budget.categoryId), jumlah: text((await c.req.parseBody()).jumlah) }
    const amount = parseRupiah(values.jumlah)
    if (amount !== null && (await store.updateBudget(budget.id, amount))) return c.redirect('/budgets?saved', 303)
    return render(c, store, budgetFormPage({ budget, categories: [], values, errors: { jumlah: AMOUNT_ERROR } }), 400)
  })

  app.post('/budgets/:id/delete', async (c) => {
    const id = idOf(c)
    if (!id || !(await deps(c.env).store.deleteBudget(id))) return notFound(c)
    return c.redirect('/budgets?removed', 303)
  })

  app.get('/notifications', async (c) => {
    const { store } = deps(c.env)
    const { shown } = await noticeState(store, new Date().toISOString())
    return render(c, store, notificationsPage({ notices: shown }))
  })

  // Kunci yang tidak dikenal tidak menyimpan apa-apa selain merapikan daftar yang sudah ditutup.
  // Panel ada di setiap halaman, jadi pemilik kembali ke halaman tempat ia menekan Dismiss (docs/22, PN-05).
  // Aturan tujuan kembalinya sama dengan tombol tema. Tanpa tujuan, kembali ke halaman Notifications seperti dulu.
  app.post('/notifications/dismiss', async (c) => {
    const { store } = deps(c.env)
    const body = await c.req.parseBody()
    const key = text(body.key)
    const { all, dismissed } = await noticeState(store, new Date().toISOString())
    await store.setSetting(DISMISSED_SETTING, JSON.stringify(dismiss(all, dismissed, key)))
    return c.redirect(typeof body.back === 'string' ? safeBack(body.back) : '/notifications', 303)
  })
}
