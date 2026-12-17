import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Deps } from './app.js'
import { addMissingDefaults, loadProviders, readProviderForm } from './providers.js'
import { MAX_FORM_BYTES } from './routes-transaksi.js'
import type { Provider } from './store.js'
import { messagePage } from './web.js'
import { providerFormPage, type SettingsErrors, settingsPage, sourcesPage } from './web-pengaturan.js'

const MAX_NAME = 60
const NOTICES: Record<string, string> = {
  tersimpan: 'Tersimpan.',
  bawaan: 'Penyedia bawaan yang hilang dipasang lagi.',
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
    c.html(
      messagePage(`${what} tidak ditemukan`, `Tidak ada ${what.toLowerCase()} dengan nomor "${c.req.param('id')}".`, 'Mungkin tautannya salah ketik.'),
      404,
    )
  const valuesOf = (p: Provider) => ({
    nama: p.name,
    domain: p.domain,
    kata_terima: p.acceptWords,
    kata_tolak: p.rejectWords,
    aktif: p.active ? 'ya' : '',
  })
  const DOMAIN_TAKEN = 'Domain ini sudah dipakai penyedia lain.'

  for (const path of ['/sumber', '/sumber/*', '/pengaturan/*']) app.use(path, bodyLimit({ maxSize: MAX_FORM_BYTES }))

  app.get('/sumber', async (c) => {
    const { store } = deps(c.env)
    const notice = noticeOf(c)
    return c.html(
      sourcesPage({
        providers: await loadProviders(store),
        stats: await store.emailStats(),
        notice: notice && NOTICES[notice],
      }),
    )
  })

  app.get('/sumber/baru', (c) =>
    c.html(providerFormPage({ values: { nama: '', domain: '', kata_terima: '', kata_tolak: '', aktif: 'ya' }, errors: {} })),
  )

  app.post('/sumber', async (c) => {
    const form = readProviderForm(await c.req.parseBody())
    if (!form.fields) return c.html(providerFormPage({ values: form.values, errors: form.errors }), 400)
    if (!(await deps(c.env).store.addProvider(form.fields))) {
      return c.html(providerFormPage({ values: form.values, errors: { domain: DOMAIN_TAKEN } }), 400)
    }
    return c.redirect('/sumber?tersimpan', 303)
  })

  app.post('/sumber/bawaan', async (c) => {
    const added = await addMissingDefaults(deps(c.env).store)
    return c.redirect(added > 0 ? '/sumber?bawaan' : '/sumber', 303)
  })

  app.get('/sumber/:id', async (c) => {
    const id = idOf(c)
    const provider = id ? await deps(c.env).store.getProvider(id) : null
    if (!id || !provider) return notFound(c, 'Penyedia')
    return c.html(providerFormPage({ id, values: valuesOf(provider), errors: {} }))
  })

  app.post('/sumber/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    if (!id || !(await store.getProvider(id))) return notFound(c, 'Penyedia')
    const form = readProviderForm(await c.req.parseBody())
    if (!form.fields) return c.html(providerFormPage({ id, values: form.values, errors: form.errors }), 400)
    if (!(await store.updateProvider(id, form.fields))) {
      return c.html(providerFormPage({ id, values: form.values, errors: { domain: DOMAIN_TAKEN } }), 400)
    }
    return c.redirect('/sumber?tersimpan', 303)
  })

  const settings = async (c: Context, extra: { errors?: SettingsErrors; newCategory?: string; owner?: string } = {}) => {
    const { store } = deps(c.env)
    const notice = noticeOf(c)
    return settingsPage({
      owner: extra.owner ?? (await store.getSetting('nama')) ?? '',
      categories: await store.listCategories(),
      newCategory: extra.newCategory,
      errors: extra.errors,
      notice: notice && NOTICES[notice],
    })
  }
  const nameError = (name: string) =>
    !name ? 'Isi namanya.' : name.length > MAX_NAME ? `Paling banyak ${MAX_NAME} huruf.` : null

  app.get('/pengaturan', async (c) => c.html(await settings(c)))

  app.post('/pengaturan/nama', async (c) => {
    const name = text((await c.req.parseBody()).nama)
    if (name.length > MAX_NAME) {
      return c.html(await settings(c, { owner: name, errors: { nama: `Paling banyak ${MAX_NAME} huruf.` } }), 400)
    }
    await deps(c.env).store.setSetting('nama', name)
    return c.redirect('/pengaturan?tersimpan', 303)
  })

  app.post('/pengaturan/kategori', async (c) => {
    const { store } = deps(c.env)
    const name = text((await c.req.parseBody()).nama)
    const TAKEN = 'Kategori dengan nama itu sudah ada.'
    // Huruf besar dan kecil dianggap sama, supaya "Makan" dan "makan" tidak menjadi dua kategori.
    const twin = (await store.listCategories()).some((k) => k.name.toLowerCase() === name.toLowerCase())
    const error = nameError(name) ?? (twin ? TAKEN : (await store.addCategory(name)) ? null : TAKEN)
    if (error) return c.html(await settings(c, { newCategory: name, errors: { kategori: error } }), 400)
    return c.redirect('/pengaturan?tersimpan', 303)
  })

  app.post('/pengaturan/kategori/:id', async (c) => {
    const { store } = deps(c.env)
    const id = idOf(c)
    const categories = await store.listCategories()
    if (!id || !categories.some((k) => k.id === id)) return notFound(c, 'Kategori')
    const name = text((await c.req.parseBody()).nama)
    const TAKEN = 'Nama itu sudah dipakai kategori lain.'
    const twin = categories.some((k) => k.id !== id && k.name.toLowerCase() === name.toLowerCase())
    const error = nameError(name) ?? (twin ? TAKEN : (await store.renameCategory(id, name)) ? null : TAKEN)
    if (error) return c.html(await settings(c, { errors: { ganti: { id, message: error, value: name } } }), 400)
    return c.redirect('/pengaturan?tersimpan', 303)
  })
}
