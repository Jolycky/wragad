import { formatRupiah } from './money.js'
import type { Notice } from './notifikasi.js'
import type { Budget, Category } from './store.js'
import { EmptyState, Layout } from './web.js'
import { CategoryChip, lookOf } from './web-kategori.js'
import { Field, PeriodNav } from './web-transaksi.js'

// Hari yang tersisa di bulan ini, hari ini ikut dihitung. `today` berbentuk "2026-12-18".
export function daysLeft(today: string): number {
  const [year, month, day] = today.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return daysInMonth - day + 1
}

// Satu baris status dalam kata-kata, supaya batang tidak membawa arti sendirian (AG-11, AG-12).
function statusLine(b: Budget, today: string | null) {
  const left = b.amount - b.spent
  if (left < 0) return `Over by ${formatRupiah(-left)}.`
  if (left === 0) return 'Nothing left this month.'
  if (today === null) return `${formatRupiah(left)} left.`
  const days = daysLeft(today)
  const perDay = Math.floor(left / days)
  return `${formatRupiah(left)} left, about ${formatRupiah(perDay)} a day for the ${days === 1 ? 'last day' : `${days} days left`}.`
}

// Layar Budgets satu bulan (AG-10, AG-11, AG-14). `today` hanya diisi kalau bulan yang dilihat adalah bulan ini.
export function budgetsPage(props: {
  month: string
  today: string | null
  budgets: Budget[]
  categories: Category[]
  notice?: string
}) {
  const { month, today, budgets, categories } = props
  const free = categories.filter((k) => !budgets.some((b) => b.categoryId === k.id))
  const left = budgets.reduce((sum, b) => sum + b.amount - b.spent, 0)
  return (
    <Layout title="Budgets" current="budgets">
      <h1>Budgets</h1>
      <PeriodNav base="/budgets" month={month} />
      <p class="ringkas">A monthly limit per category. Spent means checked expenses in that category this month.</p>
      {props.notice && (
        <div class="kabar" role="status">
          <p>{props.notice}</p>
        </div>
      )}
      {categories.length === 0 ? (
        <EmptyState title="Add a category first" action={{ href: '/settings', label: 'Open Settings' }}>
          <p>A budget belongs to a category, and there are no categories yet. Add them in Settings.</p>
        </EmptyState>
      ) : budgets.length === 0 ? (
        <EmptyState title="No budgets yet" action={{ href: '/budgets/new', label: 'Add budget' }}>
          <p>Pick a category and how much you want to spend on it each month. This page then shows what is left.</p>
        </EmptyState>
      ) : (
        <>
          <dl class="total">
            <div class="angka utama">
              <dt>{left < 0 ? 'Over budget' : 'Left to spend'}</dt>
              <dd>{left < 0 ? `Over by ${formatRupiah(-left)}` : formatRupiah(left)}</dd>
            </div>
          </dl>
          <section class="kartu">
            <header class="kartu-kepala">
              <h2>Your budgets</h2>
            </header>
            <ul class="daftar anggaran">
              {budgets.map((b) => {
                const over = b.spent >= b.amount
                const share = Math.min(100, Math.round((b.spent / b.amount) * 100))
                return (
                  <li>
                    <a class="berchip" href={`/budgets/${b.id}`}>
                      <CategoryChip id={b.categoryId} icon={b.categoryIcon} color={b.categoryColor} />
                      <span>
                        <span class="subjek">{b.category}</span>
                        <span class="pengirim">
                          {formatRupiah(b.spent)} of {formatRupiah(b.amount)}
                        </span>
                        <span class={`batang k${lookOf({ id: b.categoryId, icon: b.categoryIcon, color: b.categoryColor }).color}${over ? ' lewat' : ''}`} aria-hidden="true">
                          <span style={`width: ${share}%`}></span>
                        </span>
                        <span class={over ? 'status-anggaran tindakan' : 'status-anggaran'}>{statusLine(b, today)}</span>
                      </span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
          {free.length > 0 && (
            <p class="aksi">
              <a class="tombol kedua" href="/budgets/new">
                Add budget
              </a>
            </p>
          )}
        </>
      )}
    </Layout>
  )
}

export type BudgetFormValues = { kategori_id: string; jumlah: string }
export type BudgetFormErrors = Partial<Record<keyof BudgetFormValues, string>>

// Tambah anggaran (pilih kategori) atau ubah batasnya (AG-13).
export function budgetFormPage(props: {
  budget?: Budget
  categories: Category[]
  values: BudgetFormValues
  errors: BudgetFormErrors
}) {
  const { budget, categories, values, errors } = props
  const title = budget ? `Budget for ${budget.category}` : 'Add budget'
  const errorCount = Object.keys(errors).length
  return (
    <Layout title={title} current="budgets">
      <a class="kembali" href="/budgets">
        Back to Budgets
      </a>
      <h1>{title}</h1>
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Not saved. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
        </p>
      )}
      <form class="isian kartu" method="post" action={budget ? `/budgets/${budget.id}` : '/budgets'}>
        {!budget && (
          <Field name="kategori_id" label="Category" error={errors.kategori_id}>
            {(attrs) => (
              <select required {...attrs}>
                <option value="">Pick a category</option>
                {categories.map((k) => (
                  <option value={String(k.id)} selected={values.kategori_id === String(k.id)}>
                    {k.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field name="jumlah" label="Monthly limit" hint="Whole rupiah, like 1.500.000. The same limit applies every month." error={errors.jumlah}>
          {(attrs) => <input type="text" inputmode="numeric" autocomplete="off" required value={values.jumlah} {...attrs} />}
        </Field>
        <p class="aksi">
          <button class="tombol" type="submit">
            {budget ? 'Save limit' : 'Save budget'}
          </button>
        </p>
      </form>
      {budget && (
        <form method="post" action={`/budgets/${budget.id}/delete`}>
          <p class="aksi">
            <button class="tombol kedua" type="submit">
              Remove budget
            </button>
          </p>
        </form>
      )}
    </Layout>
  )
}

// Daftar notifikasi (NT-10, NT-21). Tombol Dismiss adalah formulir kecil, jadi bekerja tanpa JavaScript.
export function notificationsPage(props: { notices: Notice[] }) {
  return (
    <Layout title="Notifications" current="notifications">
      <h1>Notifications</h1>
      {props.notices.length === 0 ? (
        <EmptyState title="Nothing needs your attention">
          <p>Budgets reaching 75%, 90%, or 100%, transactions waiting in Review, and emails that could not be read show up here.</p>
        </EmptyState>
      ) : (
        <ul class="kartu daftar-notifikasi">
          {props.notices.map((n) => (
            <li>
              <p>{n.text}</p>
              <div class="aksi-notifikasi">
                <a href={n.href}>{n.action}</a>
                <form method="post" action="/notifications/dismiss">
                  <input type="hidden" name="key" value={n.key} />
                  <button class="tombol kedua" type="submit">
                    Dismiss
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  )
}
