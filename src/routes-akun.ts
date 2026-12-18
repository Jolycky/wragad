import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import { formatRupiah, parseBalance } from './money.js'
import { MAX_FORM_BYTES } from './routes-transaksi.js'
import { MAX_ACCOUNT } from './transaksi-form.js'
import { messagePage, render } from './web.js'
import { type AccountFormErrors, type AccountFormValues, accountFormPage, accountsPage } from './web-akun.js'

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const TAKEN = 'Another account already uses that name.'

// Memeriksa formulir akun. Mengembalikan nilai yang siap disimpan, atau pesan per isian.
function readAccountForm(body: Record<string, unknown>) {
  const values: AccountFormValues = { nama: text(body.nama), saldo_awal: text(body.saldo_awal) }
  const errors: AccountFormErrors = {}
  if (!values.nama) errors.nama = 'Write the account name.'
  else if (values.nama.length > MAX_ACCOUNT) errors.nama = `Use at most ${MAX_ACCOUNT} characters.`
  const opening = parseBalance(values.saldo_awal)
  if (opening === null) {
    errors.saldo_awal = 'Write a whole number of rupiah, like 250.000 or -1.500.000. Leave it empty for zero.'
  }
  return { values, errors, opening: opening ?? 0 }
}

// Rute layar Accounts (docs/18-spec-accounts.md). Dipanggil sekali dari createApp.
export function accountRoutes<E extends object>(app: Hono<{ Bindings: E }>, deps: (env: E) => Deps) {
  const idOf = (c: Context) => {
    const id = Number(c.req.param('id'))
    return Number.isInteger(id) && id > 0 ? id : null
  }
  const notFound = (c: Context) =>
    render(
      c,
      deps(c.env).store,
      messagePage('Account not found', `There is no account with ID "${c.req.param('id')}".`, 'The link may have a typo.'),
      404,
    )

  for (const path of ['/accounts', '/accounts/*']) app.use(path, bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.get('/accounts', async (c) => {
    const { store } = deps(c.env)
    return render(
      c,
      store,
      accountsPage({
        accounts: await store.listAccounts(),
        unset: await store.listUnsetAccounts(),
        notice: c.req.query('saved') !== undefined ? 'Account saved.' : undefined,
      }),
    )
  })

  // ?name= mengisi nama dari daftar "Not set up yet" (AK-11).
  app.get('/accounts/new', (c) =>
    render(c, deps(c.env).store, accountFormPage({ values: { nama: c.req.query('name') ?? '', saldo_awal: '' }, errors: {} })),
  )

  app.post('/accounts', async (c) => {
    const { store } = deps(c.env)
    const form = readAccountForm(await c.req.parseBody())
    if (Object.keys(form.errors).length === 0) {
      if (await store.addAccount(form.values.nama, form.opening, new Date().toISOString())) return c.redirect('/accounts?saved', 303)
      form.errors.nama = TAKEN
    }
    return render(c, store, accountFormPage({ values: form.values, errors: form.errors }), 400)
  })

  app.get('/accounts/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const account = id ? await store.getAccount(id) : null
    if (!id || !account) return notFound(c)
    const opening = account.openingBalance
    const values = {
      nama: account.name,
      saldo_awal: opening === 0 ? '' : `${opening < 0 ? '-' : ''}${formatRupiah(Math.abs(opening)).replace('Rp', '')}`,
    }
    return render(c, store, accountFormPage({ id, values, errors: {} }))
  })

  app.post('/accounts/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id || !(await store.getAccount(id))) return notFound(c)
    const form = readAccountForm(await c.req.parseBody())
    if (Object.keys(form.errors).length === 0) {
      if (await store.updateAccount(id, form.values.nama, form.opening)) return c.redirect('/accounts?saved', 303)
      form.errors.nama = TAKEN
    }
    return render(c, store, accountFormPage({ id, values: form.values, errors: form.errors }), 400)
  })
}
