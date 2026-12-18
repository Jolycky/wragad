import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import { addMissingDefaults, loadProviders, readProviderForm } from './providers.js'
import { GMAIL_MESSAGES, gmailRoutes } from './routes-gmail.js'
import { MAX_FORM_BYTES } from './routes-transaksi.js'
import type { Provider } from './store.js'
import { readLastSync } from './sync.js'
import { messagePage, render } from './web.js'
import {
  type CategoryFormErrors,
  categoryFormPage,
  categoryValues,
  providerFormPage,
  type SettingsErrors,
  settingsPage,
  type GmailCardErrors,
  sourcesPage,
} from './web-pengaturan.js'
import { CATEGORY_COLORS, isCategoryIcon } from './web-kategori.js'

const MAX_NAME = 60
const NOTICES: Record<string, string> = {
  saved: 'Saved.',
  defaults: 'The missing default senders were added back.',
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

// Rute layar Sumber dan Pengaturan. Dipanggil sekali dari createApp.
export function settingsRoutes<E extends object>(app: Hono<{ Bindings: E }>, deps: (env: E) => Deps) {
  const idOf = (c: Context) => {
    const id = Number(c.req.param('id'))
    return Number.isInteger(id) && id > 0 ? id : null
  }
  const noticeOf = (c: Context) => Object.keys(NOTICES).find((key) => c.req.query(key) !== undefined)
  const notFound = (c: Context, what: string) =>
    render(c, deps(c.env).store,
      messagePage(`${what} not found`, `There is no ${what.toLowerCase()} with ID "${c.req.param('id')}".`, 'The link may have a typo.'),
      404,
    )
  const valuesOf = (p: Provider) => ({
    nama: p.name,
    domain: p.domain,
    kata_terima: p.acceptWords,
    kata_tolak: p.rejectWords,
    aktif: p.active ? 'ya' : '',
  })
  const DOMAIN_TAKEN = 'Another sender already uses this domain.'

  for (const path of ['/sources', '/sources/*', '/settings/*']) app.use(path, bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.get('/sources', async (c) => {
    const { store } = deps(c.env)
    const notice = noticeOf(c)
    return render(c, deps(c.env).store,
      sourcesPage({
        providers: await loadProviders(store),
        stats: await store.emailStats(),
        notice: notice && NOTICES[notice],
      }),
    )
  })

  app.get('/sources/new', (c) =>
    render(c, deps(c.env).store, providerFormPage({ values: { nama: '', domain: '', kata_terima: '', kata_tolak: '', aktif: 'ya' }, errors: {} })),
  )

  app.post('/sources', async (c) => {
    const form = readProviderForm(await c.req.parseBody())
    if (!form.fields) return render(c, deps(c.env).store, providerFormPage({ values: form.values, errors: form.errors }), 400)
    if (!(await deps(c.env).store.addProvider(form.fields))) {
      return render(c, deps(c.env).store, providerFormPage({ values: form.values, errors: { domain: DOMAIN_TAKEN } }), 400)
    }
    return c.redirect('/sources?saved', 303)
  })

  app.post('/sources/defaults', async (c) => {
    const added = await addMissingDefaults(deps(c.env).store)
    return c.redirect(added > 0 ? '/sources?defaults' : '/sources', 303)
  })

  app.get('/sources/:id', async (c) => {
    const id = idOf(c)
    const provider = id ? await deps(c.env).store.getProvider(id) : null
    if (!id || !provider) return notFound(c, 'Sender')
    return render(c, deps(c.env).store, providerFormPage({ id, values: valuesOf(provider), errors: {} }))
  })

  app.post('/sources/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id || !(await store.getProvider(id))) return notFound(c, 'Sender')
    const form = readProviderForm(await c.req.parseBody())
    if (!form.fields) return render(c, deps(c.env).store, providerFormPage({ id, values: form.values, errors: form.errors }), 400)
    if (!(await store.updateProvider(id, form.fields))) {
      return render(c, deps(c.env).store, providerFormPage({ id, values: form.values, errors: { domain: DOMAIN_TAKEN } }), 400)
    }
    return c.redirect('/sources?saved', 303)
  })

  const gmailCard = async (c: Context, extra: { gmailErrors?: GmailCardErrors; gmailClientId?: string }) => {
    const { store, gmail } = deps(c.env)
    if (!gmail) return null
    const status = await gmail.status()
    // Google menolak sambungan yang tersimpan: penarikan terakhir gagal dengan alasan login (GC-21).
    const last = status.address ? await readLastSync(store) : null
    // Hanya kode yang kita kenal. "constructor" dan "__proto__" bukan pesan, walau objek JavaScript punya kunci itu.
    const code = c.req.query('gmail') ?? ''
    return {
      address: status.address,
      clientId: extra.gmailClientId ?? status.clientId,
      hasSecret: status.hasSecret,
      needsReconnect: last !== null && !last.ok && last.reason === 'login',
      message: Object.hasOwn(GMAIL_MESSAGES, code) ? GMAIL_MESSAGES[code] : undefined,
      errors: extra.gmailErrors ?? {},
    }
  }

  const settings = async (
    c: Context,
    extra: { errors?: SettingsErrors; newCategory?: string; owner?: string; gmailErrors?: GmailCardErrors; gmailClientId?: string } = {},
  ) => {
    const { store } = deps(c.env)
    const notice = noticeOf(c)
    return settingsPage({
      gmail: await gmailCard(c, extra),
      owner: extra.owner ?? (await store.getSetting('nama')) ?? '',
      categories: await store.listCategories(),
      newCategory: extra.newCategory,
      errors: extra.errors,
      notice: notice && NOTICES[notice],
    })
  }
  const nameError = (name: string) =>
    !name ? 'Fill in the name.' : name.length > MAX_NAME ? `Use at most ${MAX_NAME} characters.` : null

  app.get('/settings', async (c) => render(c, deps(c.env).store, await settings(c)))

  app.post('/settings/name', async (c) => {
    const name = text((await c.req.parseBody()).nama)
    if (name.length > MAX_NAME) {
      return render(c, deps(c.env).store, await settings(c, { owner: name, errors: { nama: `Use at most ${MAX_NAME} characters.` } }), 400)
    }
    await deps(c.env).store.setSetting('nama', name)
    return c.redirect('/settings?saved', 303)
  })

  app.post('/settings/categories', async (c) => {
    const { store } = deps(c.env)
    const name = text((await c.req.parseBody()).nama)
    const TAKEN = 'A category with that name already exists.'
    // Huruf besar dan kecil dianggap sama, supaya "Makan" dan "makan" tidak menjadi dua kategori.
    const twin = (await store.listCategories()).some((k) => k.name.toLowerCase() === name.toLowerCase())
    const error = nameError(name) ?? (twin ? TAKEN : (await store.addCategory(name)) ? null : TAKEN)
    if (error) return render(c, deps(c.env).store, await settings(c, { newCategory: name, errors: { kategori: error } }), 400)
    return c.redirect('/settings?saved', 303)
  })

  app.get('/settings/categories/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const category = id ? (await store.listCategories()).find((k) => k.id === id) : undefined
    if (!category) return notFound(c, 'Category')
    return render(c, store, categoryFormPage({ category, values: categoryValues(category), errors: {} }))
  })

  // Menyimpan nama, ikon, dan warna kategori (KT-03, KT-12).
  app.post('/settings/categories/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const categories = await store.listCategories()
    const category = categories.find((k) => k.id === id)
    if (!id || !category) return notFound(c, 'Category')
    const body = await c.req.parseBody()
    // Formulir yang hanya mengirim nama tetap boleh. Ikon dan warna yang tidak dikirim disimpan apa adanya,
    // termasuk yang masih kosong, supaya bawaan tampilan tidak ikut tertulis ke database.
    const sentIcon = body.ikon !== undefined
    const sentColor = body.warna !== undefined
    const values = {
      nama: text(body.nama),
      ikon: sentIcon ? text(body.ikon) : categoryValues(category).ikon,
      warna: sentColor ? text(body.warna) : categoryValues(category).warna,
    }
    const errors: CategoryFormErrors = {}
    const twin = categories.some((k) => k.id !== id && k.name.toLowerCase() === values.nama.toLowerCase())
    const nameProblem = nameError(values.nama) ?? (twin ? 'Another category already uses that name.' : null)
    if (nameProblem) errors.nama = nameProblem
    if (sentIcon && !isCategoryIcon(values.ikon)) errors.ikon = 'Pick one of the icons below.'
    // Hanya satu angka 1 sampai 7. Number() akan menerima juga bentuk seperti 0x3 atau 3e0.
    if (sentColor && !new RegExp(`^[1-${CATEGORY_COLORS.length}]$`).test(values.warna)) errors.warna = 'Pick one of the colours below.'
    if (Object.keys(errors).length === 0) {
      const icon = sentIcon ? values.ikon : category.icon
      const color = sentColor ? Number(values.warna) : category.color
      const saved = await store.updateCategory(id, { name: values.nama, icon, color })
      if (saved) return c.redirect('/settings?saved', 303)
      errors.nama = 'Another category already uses that name.'
    }
    return render(c, store, categoryFormPage({ category, values, errors }), 400)
  })

  gmailRoutes(app, deps, async (c, extra) => render(c, deps(c.env).store, await settings(c, extra), 400))
}
