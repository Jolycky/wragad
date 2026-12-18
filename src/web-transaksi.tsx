import { formatRupiah } from './money.js'
import type { Category, SummaryRow, Transaction } from './store.js'
import type { FormErrors, FormValues } from './transaksi-form.js'
import { formatMonth, isMonth, shiftMonth, wibParts } from './waktu.js'
import { count, EmptyState, formatDay, formatTime, Layout } from './web.js'
import { CategoryChip, lookOf } from './web-kategori.js'

// Arah uang dibawa oleh tanda dan teks. Warna tidak dipakai, supaya tetap terbaca tanpa warna.
export function Amount(props: { t: Pick<Transaction, 'amount' | 'direction'> }) {
  const out = props.t.direction === 'keluar'
  return (
    <span class="jumlah">
      <span class="sr">{out ? 'Expense ' : 'Income '}</span>
      {out ? '−' : '+'}
      {formatRupiah(props.t.amount)}
    </span>
  )
}

// Pindah ke bulan sebelum dan sesudahnya. Hanya bulan yang sah dan sudah datang yang ditawarkan.
export function PeriodNav(props: { base: string; month: string }) {
  const prev = shiftMonth(props.month, -1)
  const next = shiftMonth(props.month, 1)
  const thisMonth = wibParts(new Date().toISOString()).month
  return (
    <nav class="periode" aria-label="Month">
      {isMonth(prev) && prev <= thisMonth && (
        <a href={`${props.base}?month=${prev}`}>
          <span aria-hidden="true">‹&nbsp;</span>
          {formatMonth(prev)}
        </a>
      )}
      <strong aria-current="page">{formatMonth(props.month)}</strong>
      {props.month < thisMonth && (
        <a href={`${props.base}?month=${next}`}>
          {formatMonth(next)}
          <span aria-hidden="true">&nbsp;›</span>
        </a>
      )}
    </nav>
  )
}

export type Notice = { kind: 'saved' } | { kind: 'restored' } | { kind: 'deleted'; id: number }

function NoticeBox(props: { notice: Notice }) {
  const n = props.notice
  return (
    <div class="kabar" role="status">
      {n.kind === 'saved' && <p>Transaction saved.</p>}
      {n.kind === 'restored' && <p>Transaction restored.</p>}
      {n.kind === 'deleted' && (
        <>
          <p>Transaction deleted.</p>
          <form method="post" action={`/transactions/${n.id}/restore`}>
            <button class="tombol kedua" type="submit">
              Undo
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

// Potongan donat sebagai conic-gradient: satu potongan per kategori dengan warnanya, dipisah celah
// sewarna kartu selebar 1,5 derajat. Satu kategori saja berarti lingkaran penuh tanpa celah (KT-30).
function donutGradient(rows: SummaryRow[], total: number) {
  const stops: string[] = []
  let at = 0
  for (const r of rows) {
    const end = at + (r.total / total) * 360
    // Celah paling lebar separuh potongan, supaya potongan yang sangat kecil tetap terlihat.
    const GAP = rows.length > 1 ? Math.min(1.5, (end - at) / 2) : 0
    const color = lookOf({ id: r.categoryId, icon: r.categoryIcon, color: r.categoryColor }).color
    stops.push(`${color ? `var(--k${color})` : 'var(--batas)'} ${at.toFixed(2)}deg ${(end - GAP).toFixed(2)}deg`)
    if (GAP) stops.push(`var(--bg) ${(end - GAP).toFixed(2)}deg ${end.toFixed(2)}deg`)
    at = end
  }
  return `conic-gradient(${stops.join(', ')})`
}

// Jumlah uang keluar dalam sekelompok transaksi. Dipakai di kepala kartu tiap hari.
const spent = (items: Transaction[]) =>
  items.filter((t) => t.direction === 'keluar').reduce((total, t) => total + t.amount, 0)

// Satu baris transaksi. Dipakai di daftar per hari dan di kartu "Transaksi terakhir".
function Row(props: { t: Transaction; withDay?: boolean }) {
  const { t } = props
  return (
    <li>
      <a class="berchip" href={`/transactions/${t.id}`}>
        <CategoryChip id={t.categoryId} icon={t.categoryIcon} color={t.categoryColor} />
        <span>
          <span class="subjek">{t.merchant}</span>
          <span class="pengirim">{[t.category ?? 'No category', t.account, t.note].filter(Boolean).join(', ')}</span>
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
    <Layout title={`Transactions in ${formatMonth(month)}`} current="transactions">
      <h1>Transactions</h1>
      <PeriodNav base="/transactions" month={month} />
      {transactions.length > 0 && (
        <>
          <p class="ringkas">{count(transactions.length, 'transaction')} recorded.</p>
          <p class="aksi">
            <a class="tombol" href="/transactions/new">
              Add transaction
            </a>
          </p>
        </>
      )}
      {props.notice && <NoticeBox notice={props.notice} />}
      {transactions.length === 0 && (
        <EmptyState
          title={`No transactions in ${formatMonth(month)} yet`}
          action={{ href: '/transactions/new', label: 'Add transaction' }}
        >
          <p>What you record will line up here by day, then get added up on the Overview page.</p>
        </EmptyState>
      )}
      {groupByDay(transactions).map((group) => (
        <section class="kartu">
          <header class="kartu-kepala">
            <h2 class="hari">{group.day}</h2>
            <span class="jam">Spent {formatRupiah(spent(group.items))}</span>
          </header>
          <ul class="daftar">
            {group.items.map((t) => (
              <Row t={t} />
            ))}
          </ul>
        </section>
      ))}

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
          Fix this: {props.error}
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
  // Nama akun yang sudah diatur, disarankan di isian "Paid with" lewat datalist.
  accounts?: string[]
  fromReview?: boolean
  fromEmail?: { id: number; subject: string | null }
  problem?: string
}) {
  const { id, values, errors, categories, fromReview, fromEmail } = props
  const editing = id !== undefined
  const title = editing ? 'Edit transaction' : 'Add transaction'
  const errorCount = Object.keys(errors).length
  const back = fromReview
    ? { href: '/review', label: 'Back to Review' }
    : fromEmail
      ? { href: `/email/${fromEmail.id}`, label: 'Back to email' }
      : { href: '/transactions', label: 'Back to transactions' }
  return (
    <Layout title={title} current={fromReview ? 'review' : fromEmail ? 'inbox' : 'transactions'}>
      <a class="kembali" href={back.href}>
        {back.label}
      </a>
      <h1>{title}</h1>
      {fromEmail && <p class="ringkas">From email: {fromEmail.subject || '(no subject)'}</p>}
      {fromReview && <p class="ringkas">Saving your changes also marks this transaction as confirmed.</p>}
      {props.problem && (
        <p class="salah" role="alert">
          {props.problem}
        </p>
      )}
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Not saved. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
        </p>
      )}
      <form class="isian kartu" method="post" action={editing ? `/transactions/${id}` : '/transactions'}>
        {fromReview && <input type="hidden" name="from" value="review" />}
        {fromEmail && <input type="hidden" name="email" value={String(fromEmail.id)} />}
        <fieldset aria-describedby={errors.arah ? 'f-arah-salah' : undefined}>
          <legend>Direction</legend>
          {errors.arah && (
            <span class="salah" id="f-arah-salah">
              Fix this: {errors.arah}
            </span>
          )}
          <div class="pilihan">
            <label>
              <input type="radio" name="arah" value="keluar" checked={values.arah !== 'masuk'} aria-invalid={errors.arah ? 'true' : undefined} />
              Expense
            </label>
            <label>
              <input type="radio" name="arah" value="masuk" checked={values.arah === 'masuk'} aria-invalid={errors.arah ? 'true' : undefined} />
              Income
            </label>
          </div>
        </fieldset>

        <Field name="jumlah" label="Amount (rupiah)" hint="A whole number. You can use dots as thousands separators." error={errors.jumlah}>
          {(attrs) => <input type="text" inputmode="numeric" autocomplete="off" required value={values.jumlah} {...attrs} />}
        </Field>

        <Field name="merchant" label="Merchant or person" hint="Where you paid, or the person who sent the money." error={errors.merchant}>
          {(attrs) => <input type="text" autocomplete="off" required maxlength={200} value={values.merchant} {...attrs} />}
        </Field>

        <div class="berdua">
          <Field name="tanggal" label="Date" error={errors.tanggal}>
            {(attrs) => <input type="date" required value={values.tanggal} {...attrs} />}
          </Field>
          <Field name="jam" label="Time (WIB)" error={errors.jam}>
            {(attrs) => <input type="time" required value={values.jam} {...attrs} />}
          </Field>
        </div>

        {categories.length > 0 && (
          <Field name="kategori" label="Category" hint="Optional." error={errors.kategori}>
            {(attrs) => (
              <select {...attrs}>
                <option value="">No category</option>
                {categories.map((c) => (
                  <option value={String(c.id)} selected={values.kategori === String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}

        <Field name="akun" label="Paid with" hint="Cash, a bank name, or a wallet name. Optional." error={errors.akun}>
          {(attrs) => (
            <input type="text" autocomplete="off" maxlength={100} value={values.akun} list="daftar-akun" {...attrs} />
          )}
        </Field>
        {(props.accounts ?? []).length > 0 && (
          <datalist id="daftar-akun">
            {(props.accounts ?? []).map((name) => (
              <option value={name} />
            ))}
          </datalist>
        )}

        <Field name="catatan" label="Note" hint="Optional." error={errors.catatan}>
          {(attrs) => <input type="text" autocomplete="off" maxlength={500} value={values.catatan} {...attrs} />}
        </Field>

        <p class="aksi">
          <button class="tombol" type="submit">
            {editing ? 'Save changes' : 'Save transaction'}
          </button>
        </p>
      </form>

      {editing && (
        <>
          <h2>Delete</h2>
          <p class="ringkas">You can bring a deleted transaction back with the Undo button that appears afterward.</p>
          <form method="post" action={`/transactions/${id}/delete`}>
            <p class="aksi">
              <button class="tombol kedua" type="submit">
                Delete this transaction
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
  return (
    <Layout title={`Overview for ${formatMonth(month)}`} current="overview">
      <h1>Overview</h1>
      <PeriodNav base="/" month={month} />
      {props.owner && <p class="ringkas">Financial records for {props.owner}.</p>}
      {(props.waiting ?? 0) > 0 && (
        <div class="kabar" role="status">
          <p>
            {props.waiting === 1
              ? '1 transaction read from email has not been checked yet, so it is not counted here.'
              : `${props.waiting} transactions read from email have not been checked yet, so they are not counted here.`}{' '}
            <a href="/review">Open Review</a>
          </p>
        </div>
      )}
      <dl class="total">
        <div class="angka utama">
          <dt>Expenses</dt>
          <dd>{formatRupiah(out)}</dd>
        </div>
        <div class="angka">
          <dt>Income</dt>
          <dd>{formatRupiah(sum('masuk'))}</dd>
        </div>
        <div class="angka">
          <dt>Net</dt>
          <dd>
            <span class="sr">{net < 0 ? 'Minus ' : net > 0 ? 'Plus ' : ''}</span>
            {net < 0 ? '\u2212' : net > 0 ? '+' : ''}
            {formatRupiah(Math.abs(net))}
          </dd>
        </div>
      </dl>
      {summary.length === 0 ? (
        <EmptyState
          title={`No transactions in ${formatMonth(month)} yet`}
          action={{ href: '/transactions/new', label: 'Add transaction' }}
        >
          <p>The three numbers above are still zero. The breakdown by category and the latest transactions appear here once you record something.</p>
        </EmptyState>
      ) : (
        <div class="dua">
          <section class="kartu">
            <header class="kartu-kepala">
              <h2>Spending by category</h2>
            </header>
            <div class="isi">
              {outgoing.length === 0 ? (
                <p class="ringkas">No expenses recorded this month.</p>
              ) : (
                <div class="grafik">
                  <div class="donat" style={`background: ${donutGradient(outgoing, out)}`} aria-hidden="true"></div>
                  <ul class="legenda">
                    {outgoing.map((r) => {
                      const share = Math.round((r.total / out) * 100)
                      return (
                        <li>
                          <CategoryChip id={r.categoryId} icon={r.categoryIcon} color={r.categoryColor} />
                          <span class="rinci-atas">
                            <span class="subjek">{r.category ?? 'No category'}</span>
                            <span class="jumlah">{formatRupiah(r.total)}</span>
                          </span>
                          <span class="pengirim">
                            {count(r.count, 'transaction')}, {share}% of expenses
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          </section>
          <section class="kartu">
            <header class="kartu-kepala">
              <h2>Latest transactions</h2>
              <a href={`/transactions?month=${month}`}>See all transactions in {formatMonth(month)}</a>
            </header>
            <ul class="daftar">
              {(props.recent ?? []).map((t) => (
                <Row t={t} withDay />
              ))}
            </ul>
          </section>
        </div>
      )}

    </Layout>
  )
}
