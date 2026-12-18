import { DEFAULT_PROVIDERS, type ProviderFormErrors, type ProviderFormValues, ruleWords } from './providers.js'
import type { Category, EmailStat, Provider } from './store.js'
import { CATEGORY_COLORS, CATEGORY_ICONS, CategoryChip, CategoryIconSvg, type CategoryIcon, lookOf } from './web-kategori.js'
import { count, EmptyState, formatWib, Layout, STATUS_LABELS } from './web.js'
import { Field } from './web-transaksi.js'

// Aturan yang hanya berisi koma tidak punya kata, jadi tidak ditampilkan sebagai aturan.
const listWords = (words: string) => (ruleWords(words).length > 0 ? words : null)

export function sourcesPage(props: { providers: Provider[]; stats: EmailStat[]; notice?: string }) {
  const { providers, stats } = props
  const missing = DEFAULT_PROVIDERS.filter((d) => !providers.some((p) => p.domain === d.domain)).length
  return (
    <Layout title="Email sources" current="sources">
      <h1>Email sources</h1>
      <p class="ringkas">
        Emails from the active providers in this list, with subjects that pass their rules, join the queue to be read as
        transactions. Other emails are still saved, only marked Ignored, except that bodies over 1 MB are not kept.
      </p>
      {props.notice && (
        <div class="kabar" role="status">
          <p>{props.notice}</p>
        </div>
      )}

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Emails received so far</h2>
        </header>
        <div class="isi">
          {stats.length === 0 ? (
            <EmptyState title="No emails have arrived yet" as="h3">
              <p>
                In Docker, emails arrive through the Gmail puller or the webhook. On Cloudflare, they arrive through Email
                Routing. How to set these up is in the README, sections "Pulling email from Gmail", "Sending a test email",
                and "On Cloudflare Workers".
              </p>
            </EmptyState>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Status</th>
                  <th scope="col" class="kanan">
                    Count
                  </th>
                  <th scope="col" class="kanan lentur">
                    Last received
                  </th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => (
                  <tr>
                    <td>{STATUS_LABELS[s.status] ?? s.status}</td>
                    <td class="kanan">{s.count}</td>
                    <td class="kanan lentur">{formatWib(s.latest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Recognized providers</h2>
        </header>
        <ul class="daftar">
            {providers.map((p) => (
              <li>
                <a href={`/sources/${p.id}`}>
                  <span>
                    <span class="subjek">{p.name}</span>
                    <span class="pengirim">
                      {[
                        p.domain,
                        listWords(p.acceptWords) && `only subjects containing: ${p.acceptWords}`,
                        listWords(p.rejectWords) && `rejects subjects containing: ${p.rejectWords}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span class="sisi">
                    <span class="lencana">{p.active ? 'Active' : 'Off'}</span>
                  </span>
                </a>
              </li>
            ))}
        </ul>
      </section>
      <p class="aksi">
        <a class="tombol" href="/sources/new">
          Add provider
        </a>
      </p>
      {missing > 0 && (
        <form method="post" action="/sources/defaults">
          <p class="aksi">
            <button class="tombol kedua" type="submit">
              Restore {count(missing, 'default provider')}
            </button>
          </p>
        </form>
      )}
    </Layout>
  )
}

export function providerFormPage(props: { id?: number; values: ProviderFormValues; errors: ProviderFormErrors }) {
  const { id, values, errors } = props
  const editing = id !== undefined
  const title = editing ? 'Edit provider' : 'Add provider'
  const errorCount = Object.keys(errors).length
  return (
    <Layout title={title} current="sources">
      <a class="kembali" href="/sources">
        Back to email sources
      </a>
      <h1>{title}</h1>
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Not saved. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
        </p>
      )}
      <form class="isian kartu" method="post" action={editing ? `/sources/${id}` : '/sources'}>
        <Field name="nama" label="Provider name" hint="The bank or wallet name, so you can recognize it in the list." error={errors.nama}>
          {(attrs) => <input type="text" autocomplete="off" required maxlength={100} value={values.nama} {...attrs} />}
        </Field>
        <Field
          name="domain"
          label="Sender domain"
          hint="The part after @ in the sender address. Its subdomains are recognized too. You can paste a full address; only the domain is kept."
          error={errors.domain}
        >
          {(attrs) => <input type="text" autocomplete="off" autocapitalize="none" required value={values.domain} {...attrs} />}
        </Field>
        <Field
          name="kata_terima"
          label="Accept words"
          hint="An email is accepted only if its subject contains one of these words. Separate them with commas. Leave empty to accept every subject."
          error={errors.kata_terima}
        >
          {(attrs) => <input type="text" autocomplete="off" maxlength={300} value={values.kata_terima} {...attrs} />}
        </Field>
        <Field
          name="kata_tolak"
          label="Reject words"
          hint="An email is ignored if its subject contains one of these words. Separate them with commas. Optional."
          error={errors.kata_tolak}
        >
          {(attrs) => <input type="text" autocomplete="off" maxlength={300} value={values.kata_tolak} {...attrs} />}
        </Field>
        <div class="pilihan">
          <label>
            <input type="checkbox" name="aktif" value="ya" checked={values.aktif === 'ya'} />
            Active. If unchecked, emails from this provider are ignored.
          </label>
        </div>
        <p class="aksi">
          <button class="tombol" type="submit">
            {editing ? 'Save changes' : 'Save provider'}
          </button>
        </p>
      </form>
    </Layout>
  )
}

export type SettingsErrors = { nama?: string; kategori?: string }

export function settingsPage(props: {
  owner: string
  categories: Category[]
  newCategory?: string
  errors?: SettingsErrors
  notice?: string
}) {
  const errors = props.errors ?? {}
  return (
    <Layout title="Settings" current="settings">
      <h1>Settings</h1>
      {props.notice && (
        <div class="kabar" role="status">
          <p>{props.notice}</p>
        </div>
      )}

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Display name</h2>
        </header>
        <div class="isi">
        <form class="isian" method="post" action="/settings/name">
          <Field name="nama" label="Name" hint="Shown on the Overview page. Optional." error={errors.nama}>
            {(attrs) => <input type="text" autocomplete="name" maxlength={60} value={props.owner} {...attrs} />}
          </Field>
          <p class="aksi">
            <button class="tombol kedua" type="submit">
              Save name
            </button>
          </p>
        </form>
        </div>
      </section>

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Categories</h2>
        </header>
        <div class="isi">
        {props.categories.length === 0 ? (
          <EmptyState title="No categories yet" as="h3">
            <p>
              Once you have some, the transaction form lets you pick a category and the Overview breaks expenses down by
              category. Add one with the field below.
            </p>
          </EmptyState>
        ) : (
          <>
            <p class="ringkas">
              Categories cannot be deleted yet, because older transactions still point to them. You can change their name,
              icon, and colour.
            </p>
            <ul class="legenda daftar-kategori">
              {props.categories.map((c) => (
                <li>
                  <CategoryChip id={c.id} icon={c.icon} color={c.color} />
                  <span class="rinci-atas">
                    <span class="subjek">{c.name}</span>
                    <a href={`/settings/categories/${c.id}`}>
                      Edit<span class="sr"> {c.name}</span>
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <form class="isian" method="post" action="/settings/categories">
          <Field name="kategori" label="New category" error={errors.kategori}>
            {(attrs) => (
              <input type="text" autocomplete="off" required maxlength={60} value={props.newCategory ?? ''} {...attrs} name="nama" />
            )}
          </Field>
          <p class="aksi">
            <button class="tombol" type="submit">
              Add category
            </button>
          </p>
        </form>
        </div>
      </section>

      <h2>What you cannot set here</h2>
      <p class="ringkas">
        Passwords, secrets, and keys are not stored in the database and cannot be changed from the web pages. They all
        live in the .env file on your computer. The list is in the README.
      </p>
    </Layout>
  )
}

export type CategoryFormValues = { nama: string; ikon: string; warna: string }
export type CategoryFormErrors = Partial<Record<keyof CategoryFormValues, string>>

// Halaman ubah satu kategori: nama, ikon, dan warna (KT-11). Tiap pilihan punya label teks yang terlihat.
export function categoryFormPage(props: { category: Category; values: CategoryFormValues; errors: CategoryFormErrors }) {
  const { category, values, errors } = props
  const errorCount = Object.keys(errors).length
  const checkedColor = Number(values.warna)
  return (
    <Layout title={`Edit category ${category.name}`} current="settings">
      <a class="kembali" href="/settings">
        Back to Settings
      </a>
      <h1>Edit category</h1>
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Not saved. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
        </p>
      )}
      <form class="isian kartu" method="post" action={`/settings/categories/${category.id}`}>
        <Field name="nama" label="Name" error={errors.nama}>
          {(attrs) => <input type="text" autocomplete="off" required maxlength={60} value={values.nama} {...attrs} />}
        </Field>
        <fieldset aria-describedby={errors.ikon ? 'f-ikon-salah' : undefined}>
          <legend>Icon</legend>
          {errors.ikon && (
            <span class="salah" id="f-ikon-salah">
              Fix this: {errors.ikon}
            </span>
          )}
          <div class="pilih-ikon">
            {(Object.keys(CATEGORY_ICONS) as CategoryIcon[]).map((key) => (
              <label>
                <input type="radio" name="ikon" value={key} checked={values.ikon === key} />
                <CategoryIconSvg name={key} />
                {CATEGORY_ICONS[key].label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset aria-describedby={errors.warna ? 'f-warna-salah' : undefined}>
          <legend>Colour</legend>
          {errors.warna && (
            <span class="salah" id="f-warna-salah">
              Fix this: {errors.warna}
            </span>
          )}
          <div class="pilih-ikon">
            {CATEGORY_COLORS.map((name, i) => (
              <label>
                <input type="radio" name="warna" value={String(i + 1)} checked={checkedColor === i + 1} />
                <CategoryChip id={category.id} icon={values.ikon} color={i + 1} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <p class="aksi">
          <button class="tombol" type="submit">
            Save category
          </button>
        </p>
      </form>
    </Layout>
  )
}

// Isian awal halaman ubah: nilai yang tersimpan, atau bawaannya kalau belum pernah dipilih.
export function categoryValues(c: Category): CategoryFormValues {
  const look = lookOf(c)
  return { nama: c.name, ikon: look.icon, warna: String(look.color) }
}
