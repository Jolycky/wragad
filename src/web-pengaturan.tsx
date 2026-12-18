import { DEFAULT_PROVIDERS, type ProviderFormErrors, type ProviderFormValues, ruleWords } from './providers.js'
import type { Category, EmailStat, Provider } from './store.js'
import { EmptyState, formatWib, Layout, STATUS_LABELS } from './web.js'
import { Field } from './web-transaksi.js'

// Aturan yang hanya berisi koma tidak punya kata, jadi tidak ditampilkan sebagai aturan.
const listWords = (words: string) => (ruleWords(words).length > 0 ? words : null)

export function sourcesPage(props: { providers: Provider[]; stats: EmailStat[]; notice?: string }) {
  const { providers, stats } = props
  const missing = DEFAULT_PROVIDERS.filter((d) => !providers.some((p) => p.domain === d.domain)).length
  return (
    <Layout title="Sumber email" current="sumber">
      <h1>Sumber email</h1>
      <p class="ringkas">
        Email dari penyedia yang aktif di daftar ini, dengan subjek yang lolos aturannya, masuk antrean untuk dibaca
        sebagai transaksi. Email lain tetap disimpan utuh, hanya ditandai Diabaikan.
      </p>
      {props.notice && (
        <div class="kabar" role="status">
          <p>{props.notice}</p>
        </div>
      )}

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Email yang sudah masuk</h2>
        </header>
        <div class="isi">
          {stats.length === 0 ? (
            <EmptyState title="Belum ada email yang masuk" as="h3">
              <p>
                Di Docker, email masuk lewat penarik Gmail atau pintu webhook. Di Cloudflare, lewat Email Routing. Caranya
                ada di README, bagian "Menarik email dari Gmail", "Mengirim email uji", dan "Di Cloudflare Workers".
              </p>
            </EmptyState>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">Status</th>
                  <th scope="col" class="kanan">
                    Jumlah
                  </th>
                  <th scope="col" class="kanan lentur">
                    Terakhir masuk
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
          <h2>Penyedia yang dikenali</h2>
        </header>
        <ul class="daftar">
            {providers.map((p) => (
              <li>
                <a href={`/sumber/${p.id}`}>
                  <span>
                    <span class="subjek">{p.name}</span>
                    <span class="pengirim">
                      {[
                        p.domain,
                        listWords(p.acceptWords) && `hanya subjek berisi: ${p.acceptWords}`,
                        listWords(p.rejectWords) && `menolak subjek berisi: ${p.rejectWords}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span class="sisi">
                    <span class="lencana">{p.active ? 'Aktif' : 'Mati'}</span>
                  </span>
                </a>
              </li>
            ))}
        </ul>
      </section>
      <p class="aksi">
        <a class="tombol" href="/sumber/baru">
          Tambah penyedia
        </a>
      </p>
      {missing > 0 && (
        <form method="post" action="/sumber/bawaan">
          <p class="aksi">
            <button class="tombol kedua" type="submit">
              Pasang lagi {missing} penyedia bawaan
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
  const title = editing ? 'Ubah penyedia' : 'Tambah penyedia'
  const errorCount = Object.keys(errors).length
  return (
    <Layout title={title} current="sumber">
      <a class="kembali" href="/sumber">
        Kembali ke sumber email
      </a>
      <h1>{title}</h1>
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Belum tersimpan. Ada {errorCount} isian yang perlu diperbaiki.
        </p>
      )}
      <form class="isian kartu" method="post" action={editing ? `/sumber/${id}` : '/sumber'}>
        <Field name="nama" label="Nama penyedia" hint="Nama bank atau dompetnya, untuk kamu kenali di daftar." error={errors.nama}>
          {(attrs) => <input type="text" autocomplete="off" required maxlength={100} value={values.nama} {...attrs} />}
        </Field>
        <Field
          name="domain"
          label="Domain pengirim"
          hint="Bagian setelah @ pada alamat pengirim. Subdomainnya ikut dikenali. Alamat lengkap boleh ditempel, yang diambil domainnya."
          error={errors.domain}
        >
          {(attrs) => <input type="text" autocomplete="off" autocapitalize="none" required value={values.domain} {...attrs} />}
        </Field>
        <Field
          name="kata_terima"
          label="Subjek yang diterima"
          hint="Email hanya diterima kalau subjeknya memuat salah satu kata ini. Pisahkan dengan koma. Kosong berarti semua subjek diterima."
          error={errors.kata_terima}
        >
          {(attrs) => <input type="text" autocomplete="off" maxlength={300} value={values.kata_terima} {...attrs} />}
        </Field>
        <Field
          name="kata_tolak"
          label="Subjek yang ditolak"
          hint="Email diabaikan kalau subjeknya memuat salah satu kata ini. Pisahkan dengan koma. Boleh kosong."
          error={errors.kata_tolak}
        >
          {(attrs) => <input type="text" autocomplete="off" maxlength={300} value={values.kata_tolak} {...attrs} />}
        </Field>
        <div class="pilihan">
          <label>
            <input type="checkbox" name="aktif" value="ya" checked={values.aktif === 'ya'} />
            Aktif. Kalau tidak dicentang, email dari penyedia ini diabaikan.
          </label>
        </div>
        <p class="aksi">
          <button class="tombol" type="submit">
            {editing ? 'Simpan perubahan' : 'Simpan penyedia'}
          </button>
        </p>
      </form>
    </Layout>
  )
}

export type SettingsErrors = { nama?: string; kategori?: string; ganti?: { id: number; message: string; value: string } }

export function settingsPage(props: {
  owner: string
  categories: Category[]
  newCategory?: string
  errors?: SettingsErrors
  notice?: string
}) {
  const errors = props.errors ?? {}
  return (
    <Layout title="Pengaturan" current="pengaturan">
      <h1>Pengaturan</h1>
      {props.notice && (
        <div class="kabar" role="status">
          <p>{props.notice}</p>
        </div>
      )}

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Nama tampilan</h2>
        </header>
        <div class="isi">
        <form class="isian" method="post" action="/pengaturan/nama">
          <Field name="nama" label="Nama" hint="Ditulis di halaman ringkasan bulan. Boleh kosong." error={errors.nama}>
            {(attrs) => <input type="text" autocomplete="name" maxlength={60} value={props.owner} {...attrs} />}
          </Field>
          <p class="aksi">
            <button class="tombol kedua" type="submit">
              Simpan nama
            </button>
          </p>
        </form>
        </div>
      </section>

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Kategori</h2>
        </header>
        <div class="isi">
        {props.categories.length === 0 ? (
          <EmptyState title="Belum ada kategori" as="h3">
            <p>
              Setelah ada, pilihan kategori muncul di formulir transaksi dan ringkasan bulan dirinci per kategori. Tambahkan
              lewat isian di bawah.
            </p>
          </EmptyState>
        ) : (
          <p class="ringkas">Kategori belum bisa dihapus, karena transaksi lama masih menunjuk ke sana. Namanya bisa diganti.</p>
        )}
        {props.categories.map((c) => {
          const failed = errors.ganti?.id === c.id ? errors.ganti : undefined
          const error = failed?.message
          return (
            <form class="isian" method="post" action={`/pengaturan/kategori/${c.id}`}>
              <Field name={`nama-${c.id}`} label={`Nama kategori ${c.name}`} error={error}>
                {(attrs) => (
                  <input type="text" autocomplete="off" required maxlength={60} value={failed?.value ?? c.name} {...attrs} name="nama" />
                )}
              </Field>
              <p class="aksi">
                <button class="tombol kedua" type="submit">
                  Ganti nama
                </button>
              </p>
            </form>
          )
        })}
        <form class="isian" method="post" action="/pengaturan/kategori">
          <Field name="kategori" label="Kategori baru" error={errors.kategori}>
            {(attrs) => (
              <input type="text" autocomplete="off" required maxlength={60} value={props.newCategory ?? ''} {...attrs} name="nama" />
            )}
          </Field>
          <p class="aksi">
            <button class="tombol" type="submit">
              Tambah kategori
            </button>
          </p>
        </form>
        </div>
      </section>

      <h2>Yang tidak diatur di sini</h2>
      <p class="ringkas">
        Kata sandi, secret, dan kunci tidak disimpan di database dan tidak bisa diubah dari halaman web. Semuanya ada di
        berkas .env di komputermu. Daftarnya ada di README.
      </p>
    </Layout>
  )
}
