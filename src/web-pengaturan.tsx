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
    <Layout title="Email senders" current="sources">
      <h1>Email senders</h1>
      <p class="ringkas">
        Emails from the active senders in this list, with subjects that pass their rules, are queued to be read as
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
                In Docker, emails arrive through the Gmail sync or the webhook. On Cloudflare, they arrive through Email
                Routing. How to set these up is in the README, sections "Connecting Gmail", "Sending a test email",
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
          <h2>Banks and wallets we read</h2>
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
          Add sender
        </a>
      </p>
      {missing > 0 && (
        <form method="post" action="/sources/defaults">
          <p class="aksi">
            <button class="tombol kedua" type="submit">
              Restore {count(missing, 'default sender')}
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
  const title = editing ? 'Edit sender' : 'Add sender'
  const errorCount = Object.keys(errors).length
  return (
    <Layout title={title} current="sources">
      <a class="kembali" href="/sources">
        Back to email senders
      </a>
      <h1>{title}</h1>
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Not saved. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
        </p>
      )}
      <form class="isian kartu" method="post" action={editing ? `/sources/${id}` : '/sources'}>
        <Field name="nama" label="Name" hint="The bank or wallet name, so you can recognize it in the list." error={errors.nama}>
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
            Active. If unchecked, emails from this sender are ignored.
          </label>
        </div>
        <p class="aksi">
          <button class="tombol" type="submit">
            {editing ? 'Save changes' : 'Save sender'}
          </button>
        </p>
      </form>
    </Layout>
  )
}

export type SettingsErrors = { nama?: string; kategori?: string }

export type GmailCardErrors = { client_id?: string; client_secret?: string }
// null: tidak ada kartu (Cloudflare). address null: belum tersambung.
export type GmailCard = {
  address: string | null
  clientId: string
  hasSecret: boolean
  needsReconnect: boolean
  message?: { text: string; failed: boolean }
  errors: GmailCardErrors
}

// Kartu Gmail (docs/21, GC-03): tiga keadaan, yaitu belum tersambung, tersambung, dan perlu disambung lagi.
function GmailSection(props: { card: GmailCard }) {
  const { card } = props
  const errorCount = Object.keys(card.errors).length
  return (
    <section class="kartu" id="gmail">
      <header class="kartu-kepala">
        <h2>Gmail</h2>
      </header>
      <div class="isi">
        {card.message && (
          <div class={card.message.failed ? 'kabar gagal' : 'kabar'} role="status">
            <p>{card.message.text}</p>
          </div>
        )}
        {card.address ? (
          <>
            <p class="ringkas">
              Connected as <strong>{card.address}</strong>. Wragad asks Gmail only for emails from your active senders, in
              read-only mode, and never changes anything in your mailbox.
            </p>
            {card.needsReconnect && (
              <div class="kabar gagal" role="status">
                <p>
                  Google no longer accepts this connection. This happens after a Google password change, after you remove
                  Wragad in your Google account, or after 7 days while the Google project is in Testing. Connect again to
                  keep pulling emails.
                </p>
                <form method="post" action="/gmail/connect">
                  <input type="hidden" name="client_id" value={card.clientId} />
                  <button class="tombol" type="submit">
                    Connect Gmail again
                  </button>
                </form>
              </div>
            )}
            <form class="isian" method="post" action="/gmail/disconnect">
              <p class="aksi">
                <button class="tombol kedua" type="submit">
                  Disconnect Gmail
                </button>
              </p>
            </form>
          </>
        ) : (
          <>
            <p class="ringkas">
              Pull your bank emails straight from Gmail. Google asks you to sign in once, and Wragad keeps the sign-in so you
              do not have to sign in again for each pull. You need a Google sign-in client of your own, made once in Google
              Cloud. The steps are in the README, section "Connecting Gmail".
            </p>
            {errorCount > 0 && (
              <p class="salah" role="alert">
                Not connected. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
              </p>
            )}
            <form class="isian" method="post" action="/gmail/connect">
              {/* Tanpa #gmail di action: peramban membawa fragment itu lewat pengalihan ke Google. Sesudah galat,
                  kolom pertama yang salah mendapat fokus, dan peramban menggulir ke sana. */}
              <Field name="client_id" label="Client ID" hint="Ends with apps.googleusercontent.com." error={card.errors.client_id}>
                {(attrs) => (
                  <input
                    type="text"
                    autocomplete="off"
                    maxlength={200}
                    value={card.clientId}
                    autofocus={Boolean(card.errors.client_id)}
                    {...attrs}
                  />
                )}
              </Field>
              <Field
                name="client_secret"
                label="Client secret"
                hint={card.hasSecret ? 'Saved. Leave empty to keep it.' : 'Stored in the database and never shown again.'}
                error={card.errors.client_secret}
              >
                {(attrs) => (
                  <input
                    type="password"
                    autocomplete="off"
                    maxlength={200}
                    autofocus={!card.errors.client_id && Boolean(card.errors.client_secret)}
                    {...attrs}
                  />
                )}
              </Field>
              <p class="aksi">
                <button class="tombol" type="submit">
                  Connect Gmail
                </button>
              </p>
            </form>
          </>
        )}
      </div>
    </section>
  )
}

export function settingsPage(props: {
  gmail: GmailCard | null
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

      {props.gmail && <GmailSection card={props.gmail} />}

      <h2>What you cannot set here</h2>
      <p class="ringkas">
        The webhook secret, the MCP token, and the AI key are not stored in the database and cannot be changed from the
        web pages. They live in the .env file on your computer. The list is in the README.
        {props.gmail && ' The Gmail sign-in above is the exception: it is kept in the database, so it survives a restart.'}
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
