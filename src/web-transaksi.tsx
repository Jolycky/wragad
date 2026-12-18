import { formatRupiah } from './money.js'
import type { Category, SummaryRow, Transaction } from './store.js'
import type { FormErrors, FormValues } from './transaksi-form.js'
import { formatMonth, shiftMonth, wibParts } from './waktu.js'
import { EmptyState, formatDay, formatTime, Layout } from './web.js'

// Arah uang dibawa oleh tanda dan teks. Warna tidak dipakai, supaya tetap terbaca tanpa warna.
export function Amount(props: { t: Pick<Transaction, 'amount' | 'direction'> }) {
  const out = props.t.direction === 'keluar'
  return (
    <span class="jumlah">
      <span class="sr">{out ? 'Keluar ' : 'Masuk '}</span>
      {out ? '−' : '+'}
      {formatRupiah(props.t.amount)}
    </span>
  )
}

function MonthLinks(props: { base: string; month: string }) {
  return (
    <p class="aksi">
      <a href={`${props.base}?bulan=${shiftMonth(props.month, -1)}`}>{formatMonth(shiftMonth(props.month, -1))}</a>
      <a href={`${props.base}?bulan=${shiftMonth(props.month, 1)}`}>{formatMonth(shiftMonth(props.month, 1))}</a>
    </p>
  )
}

export type Notice = { kind: 'tersimpan' } | { kind: 'dipulihkan' } | { kind: 'dihapus'; id: number }

function NoticeBox(props: { notice: Notice }) {
  const n = props.notice
  return (
    <div class="kabar" role="status">
      {n.kind === 'tersimpan' && <p>Transaksi tersimpan.</p>}
      {n.kind === 'dipulihkan' && <p>Transaksi dikembalikan.</p>}
      {n.kind === 'dihapus' && (
        <>
          <p>Transaksi dihapus.</p>
          <form method="post" action={`/transaksi/${n.id}/pulihkan`}>
            <button class="tombol kedua" type="submit">
              Urungkan
            </button>
          </form>
        </>
      )}
    </div>
  )
}

function groupByDay(transactions: Transaction[]) {
  const groups: { day: string; items: Transaction[] }[] = []
  for (const t of transactions) {
    const day = formatDay(t.occurredAt)
    const last = groups.at(-1)
    if (last?.day === day) last.items.push(t)
    else groups.push({ day, items: [t] })
  }
  return groups
}

// Jumlah uang keluar dalam sekelompok transaksi. Dipakai di kepala kartu tiap hari.
const spent = (items: Transaction[]) =>
  items.filter((t) => t.direction === 'keluar').reduce((total, t) => total + t.amount, 0)

// Satu baris transaksi. Dipakai di daftar per hari dan di kartu "Transaksi terakhir".
function Row(props: { t: Transaction; withDay?: boolean }) {
  const { t } = props
  return (
    <li>
      <a href={`/transaksi/${t.id}`}>
        <span>
          <span class="subjek">{t.merchant}</span>
          <span class="pengirim">{[t.category ?? 'Tanpa kategori', t.account, t.note].filter(Boolean).join(', ')}</span>
        </span>
        <span class="sisi">
          <Amount t={t} />
          <span class="jam">{props.withDay ? `${formatDay(t.occurredAt)}, ${formatTime(t.occurredAt)}` : formatTime(t.occurredAt)}</span>
        </span>
      </a>
    </li>
  )
}

export function transactionsPage(props: { month: string; transactions: Transaction[]; notice?: Notice }) {
  const { month, transactions } = props
  return (
    <Layout title={`Transaksi ${formatMonth(month)}`} current="transaksi">
      <h1>Transaksi {formatMonth(month)}</h1>
      {transactions.length > 0 && (
        <>
          <p class="ringkas">{transactions.length} transaksi tercatat.</p>
          <p class="aksi">
            <a class="tombol" href="/transaksi/baru">
              Catat transaksi
            </a>
          </p>
        </>
      )}
      {props.notice && <NoticeBox notice={props.notice} />}
      {transactions.length === 0 && (
        <EmptyState
          title={`Belum ada transaksi di ${formatMonth(month)}`}
          action={{ href: '/transaksi/baru', label: 'Catat transaksi' }}
        >
          <p>Yang kamu catat akan berbaris di sini per hari, lalu dijumlahkan di halaman Bulan ini.</p>
        </EmptyState>
      )}
      {groupByDay(transactions).map((group) => (
        <section class="kartu">
          <header class="kartu-kepala">
            <h2 class="hari">{group.day}</h2>
            <span class="jam">Keluar {formatRupiah(spent(group.items))}</span>
          </header>
          <ul class="daftar">
            {group.items.map((t) => (
              <Row t={t} />
            ))}
          </ul>
        </section>
      ))}
      <h2>Bulan lain</h2>
      <MonthLinks base="/transaksi" month={month} />
    </Layout>
  )
}

// Satu kolom formulir: label, petunjuk, pesan salah, lalu kontrolnya.
// Pesan salah disambungkan ke kontrol lewat aria-describedby supaya ikut dibacakan.
export function Field(props: {
  name: string
  label: string
  hint?: string
  error?: string
  children: (attrs: { id: string; name: string; 'aria-invalid'?: 'true'; 'aria-describedby'?: string }) => unknown
}) {
  const id = `f-${props.name}`
  const describedBy = [props.hint && `${id}-petunjuk`, props.error && `${id}-salah`].filter(Boolean).join(' ')
  return (
    <div>
      <label for={id}>{props.label}</label>
      {props.hint && (
        <span class="petunjuk" id={`${id}-petunjuk`}>
          {props.hint}
        </span>
      )}
      {props.error && (
        <span class="salah" id={`${id}-salah`}>
          Perlu diperbaiki: {props.error}
        </span>
      )}
      {props.children({
        id,
        name: props.name,
        'aria-invalid': props.error ? 'true' : undefined,
        'aria-describedby': describedBy || undefined,
      })}
    </div>
  )
}

// fromReview: dibuka dari layar Tinjau, jadi tombol kembali dan tujuan sesudah menyimpan ke sana.
// fromEmail: transaksi baru yang dicatat dari satu email. Sesudah tersimpan, email itu menjadi Terbaca.
// problem: kegagalan yang bukan milik satu isian.
export function transactionFormPage(props: {
  id?: number
  values: FormValues
  errors: FormErrors
  categories: Category[]
  fromReview?: boolean
  fromEmail?: { id: number; subject: string | null }
  problem?: string
}) {
  const { id, values, errors, categories, fromReview, fromEmail } = props
  const editing = id !== undefined
  const title = editing ? 'Ubah transaksi' : 'Catat transaksi'
  const errorCount = Object.keys(errors).length
  const back = fromReview
    ? { href: '/tinjau', label: 'Kembali ke Tinjau' }
    : fromEmail
      ? { href: `/email/${fromEmail.id}`, label: 'Kembali ke email' }
      : { href: '/transaksi', label: 'Kembali ke daftar transaksi' }
  return (
    <Layout title={title} current={fromReview ? 'tinjau' : fromEmail ? 'email' : 'transaksi'}>
      <a class="kembali" href={back.href}>
        {back.label}
      </a>
      <h1>{title}</h1>
      {fromEmail && <p class="ringkas">Dari email: {fromEmail.subject || '(tanpa subjek)'}</p>}
      {fromReview && <p class="ringkas">Menyimpan perubahan sekaligus menandai transaksi ini benar.</p>}
      {props.problem && (
        <p class="salah" role="alert">
          {props.problem}
        </p>
      )}
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Belum tersimpan. Ada {errorCount} isian yang perlu diperbaiki.
        </p>
      )}
      <form class="isian kartu" method="post" action={editing ? `/transaksi/${id}` : '/transaksi'}>
        {fromReview && <input type="hidden" name="dari" value="tinjau" />}
        {fromEmail && <input type="hidden" name="email" value={String(fromEmail.id)} />}
        <fieldset aria-describedby={errors.arah ? 'f-arah-salah' : undefined}>
          <legend>Arah uang</legend>
          {errors.arah && (
            <span class="salah" id="f-arah-salah">
              Perlu diperbaiki: {errors.arah}
            </span>
          )}
          <div class="pilihan">
            <label>
              <input type="radio" name="arah" value="keluar" checked={values.arah !== 'masuk'} aria-invalid={errors.arah ? 'true' : undefined} />
              Uang keluar
            </label>
            <label>
              <input type="radio" name="arah" value="masuk" checked={values.arah === 'masuk'} aria-invalid={errors.arah ? 'true' : undefined} />
              Uang masuk
            </label>
          </div>
        </fieldset>

        <Field name="jumlah" label="Jumlah (rupiah)" hint="Angka bulat. Titik boleh dipakai sebagai pemisah ribuan." error={errors.jumlah}>
          {(attrs) => <input type="text" inputmode="numeric" autocomplete="off" required value={values.jumlah} {...attrs} />}
        </Field>

        <Field name="merchant" label="Tempat atau orang" hint="Tempat kamu membayar, atau orang yang mengirim uang." error={errors.merchant}>
          {(attrs) => <input type="text" autocomplete="off" required maxlength={200} value={values.merchant} {...attrs} />}
        </Field>

        <div class="berdua">
          <Field name="tanggal" label="Tanggal" error={errors.tanggal}>
            {(attrs) => <input type="date" required value={values.tanggal} {...attrs} />}
          </Field>
          <Field name="jam" label="Jam (WIB)" error={errors.jam}>
            {(attrs) => <input type="time" required value={values.jam} {...attrs} />}
          </Field>
        </div>

        {categories.length > 0 && (
          <Field name="kategori" label="Kategori" hint="Boleh kosong." error={errors.kategori}>
            {(attrs) => (
              <select {...attrs}>
                <option value="">Tanpa kategori</option>
                {categories.map((c) => (
                  <option value={String(c.id)} selected={values.kategori === String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}

        <Field name="akun" label="Dibayar dengan" hint="Tunai, nama bank, atau nama dompet. Boleh kosong." error={errors.akun}>
          {(attrs) => <input type="text" autocomplete="off" maxlength={100} value={values.akun} {...attrs} />}
        </Field>

        <Field name="catatan" label="Catatan" hint="Boleh kosong." error={errors.catatan}>
          {(attrs) => <input type="text" autocomplete="off" maxlength={500} value={values.catatan} {...attrs} />}
        </Field>

        <p class="aksi">
          <button class="tombol" type="submit">
            {editing ? 'Simpan perubahan' : 'Simpan transaksi'}
          </button>
        </p>
      </form>

      {editing && (
        <>
          <h2>Hapus</h2>
          <p class="ringkas">Transaksi yang dihapus masih bisa dikembalikan lewat tombol Urungkan yang muncul sesudahnya.</p>
          <form method="post" action={`/transaksi/${id}/hapus`}>
            <p class="aksi">
              <button class="tombol kedua" type="submit">
                Hapus transaksi ini
              </button>
            </p>
          </form>
        </>
      )}
    </Layout>
  )
}

// Isian awal formulir kosong: hari ini dan jam sekarang di WIB, arah keluar.
export function emptyFormValues(nowIso: string): FormValues {
  const now = wibParts(nowIso)
  return { tanggal: now.date, jam: now.time, jumlah: '', arah: 'keluar', merchant: '', akun: '', kategori: '', catatan: '' }
}

export function formValuesOf(t: Transaction): FormValues {
  const when = wibParts(t.occurredAt)
  return {
    tanggal: when.date,
    jam: when.time,
    jumlah: String(t.amount),
    arah: t.direction,
    merchant: t.merchant,
    akun: t.account ?? '',
    kategori: t.categoryId === null ? '' : String(t.categoryId),
    catatan: t.note ?? '',
  }
}

// "Saya masih aman bulan ini?" Uang keluar sebagai angka utama, lalu rincian per kategori dan
// beberapa transaksi terakhir. Batang kategori digambar dengan CSS, tanpa JavaScript.
// waiting: transaksi hasil baca email yang belum dicek, jadi belum ikut dihitung.
export function monthPage(props: {
  month: string
  summary: SummaryRow[]
  owner?: string | null
  recent?: Transaction[]
  waiting?: number
}) {
  const { month, summary } = props
  const sum = (direction: string) =>
    summary.filter((r) => r.direction === direction).reduce((total, r) => total + r.total, 0)
  const outgoing = summary.filter((r) => r.direction === 'keluar')
  const out = sum('keluar')
  const net = sum('masuk') - out
  const heading = `Ringkasan ${formatMonth(month)}`
  return (
    <Layout title={heading} current="bulan">
      <h1>{heading}</h1>
      {props.owner && <p class="ringkas">Catatan keuangan {props.owner}.</p>}
      {(props.waiting ?? 0) > 0 && (
        <div class="kabar" role="status">
          <p>
            {props.waiting} transaksi hasil baca email belum dicek, jadi belum ikut dihitung di sini.{' '}
            <a href="/tinjau">Buka Tinjau</a>
          </p>
        </div>
      )}
      <dl class="total">
        <div class="angka utama">
          <dt>Uang keluar</dt>
          <dd>{formatRupiah(out)}</dd>
        </div>
        <div class="angka">
          <dt>Uang masuk</dt>
          <dd>{formatRupiah(sum('masuk'))}</dd>
        </div>
        <div class="angka">
          <dt>Selisih</dt>
          <dd>
            <span class="sr">{net < 0 ? 'Kurang ' : net > 0 ? 'Lebih ' : ''}</span>
            {net < 0 ? '\u2212' : net > 0 ? '+' : ''}
            {formatRupiah(Math.abs(net))}
          </dd>
        </div>
      </dl>
      {summary.length === 0 ? (
        <EmptyState
          title={`Belum ada transaksi di ${formatMonth(month)}`}
          action={{ href: '/transaksi/baru', label: 'Catat transaksi' }}
        >
          <p>Tiga angka di atas masih nol. Rincian per kategori dan transaksi terakhir muncul di sini setelah ada yang dicatat.</p>
        </EmptyState>
      ) : (
        <div class="dua">
          <section class="kartu">
            <header class="kartu-kepala">
              <h2>Uang keluar per kategori</h2>
            </header>
            <div class="isi">
              {outgoing.length === 0 ? (
                <p class="ringkas">Tidak ada uang keluar yang tercatat di bulan ini.</p>
              ) : (
                <ul class="rinci">
                  {outgoing.map((r) => {
                    const share = Math.round((r.total / out) * 100)
                    return (
                      <li>
                        <span class="rinci-atas">
                          <span class="subjek">{r.category ?? 'Tanpa kategori'}</span>
                          <span class="jumlah">{formatRupiah(r.total)}</span>
                        </span>
                        <span class="batang" aria-hidden="true">
                          <span style={`width: ${share}%`}></span>
                        </span>
                        <span class="pengirim">
                          {r.count} transaksi, {share}% dari uang keluar
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </section>
          <section class="kartu">
            <header class="kartu-kepala">
              <h2>Transaksi terakhir</h2>
              <a href={`/transaksi?bulan=${month}`}>Lihat semua transaksi {formatMonth(month)}</a>
            </header>
            <ul class="daftar">
              {(props.recent ?? []).map((t) => (
                <Row t={t} withDay />
              ))}
            </ul>
          </section>
        </div>
      )}
      <h2>Bulan lain</h2>
      <MonthLinks base="/bulan" month={month} />
    </Layout>
  )
}
