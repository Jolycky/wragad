import { formatRupiah } from './money.js'
import type { AccountWithBalance } from './store.js'
import { count, EmptyState, Layout } from './web.js'
import { Field } from './web-transaksi.js'

// Saldo bisa minus (kartu yang berutang). Tandanya dibawa tanda minus dan teks tersembunyi, bukan warna.
function Balance(props: { amount: number }) {
  const minus = props.amount < 0
  return (
    <span class="jumlah">
      {minus && <span class="sr">Minus </span>}
      {minus ? '−' : ''}
      {formatRupiah(Math.abs(props.amount))}
    </span>
  )
}

// Layar Accounts (docs/18-spec-accounts.md, AK-10, AK-11, AK-13).
export function accountsPage(props: {
  accounts: AccountWithBalance[]
  unset: { name: string; count: number }[]
  notice?: string
}) {
  const { accounts, unset } = props
  const total = accounts.reduce((sum, a) => sum + a.balance, 0)
  return (
    <Layout title="Accounts" current="accounts">
      <h1>Accounts</h1>
      <p class="ringkas">
        A balance is the opening balance plus checked income, minus checked expenses, from transactions paid with that account.
      </p>
      {props.notice && (
        <div class="kabar" role="status">
          <p>{props.notice}</p>
        </div>
      )}
      {accounts.length === 0 && unset.length === 0 ? (
        <EmptyState title="No accounts yet" action={{ href: '/accounts/new', label: 'Add account' }}>
          <p>
            An account is where money sits: cash, a bank account, a wallet, or a card. Add one with its balance today, and
            every transaction paid with it moves that balance.
          </p>
        </EmptyState>
      ) : (
        <>
          {accounts.length > 0 && (
            <dl class="total">
              <div class="angka utama">
                <dt>Total balance</dt>
                <dd>
                  <Balance amount={total} />
                </dd>
              </div>
            </dl>
          )}
          {accounts.length > 0 && (
            <section class="kartu">
              <header class="kartu-kepala">
                <h2>Your accounts</h2>
                <span class="jam">{count(accounts.length, 'account')}</span>
              </header>
              <ul class="daftar">
                {accounts.map((a) => (
                  <li>
                    <a href={`/accounts/${a.id}`}>
                      <span>
                        <span class="subjek">{a.name}</span>
                        <span class="pengirim">{count(a.count, 'transaction')}</span>
                      </span>
                      <span class="sisi">
                        <Balance amount={a.balance} />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {unset.length > 0 && (
            <section class="kartu">
              <header class="kartu-kepala">
                <h2>Not set up yet</h2>
              </header>
              <div class="isi">
                <p class="ringkas">These names appear in "Paid with" on your transactions. Set one up to see its balance.</p>
              </div>
              <ul class="daftar">
                {unset.map((u) => (
                  <li>
                    <a href={`/accounts/new?name=${encodeURIComponent(u.name)}`}>
                      <span>
                        <span class="subjek">{u.name}</span>
                        <span class="pengirim">{count(u.count, 'transaction')}</span>
                      </span>
                      <span class="sisi">
                        <span class="jam">Set up</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p class="aksi">
            <a class={accounts.length === 0 ? 'tombol' : 'tombol kedua'} href="/accounts/new">
              Add account
            </a>
          </p>
        </>
      )}
    </Layout>
  )
}

export type AccountFormValues = { nama: string; saldo_awal: string }
export type AccountFormErrors = Partial<Record<keyof AccountFormValues, string>>

// Tambah atau ubah akun: nama dan saldo awal (AK-12).
export function accountFormPage(props: { id?: number; values: AccountFormValues; errors: AccountFormErrors }) {
  const { id, values, errors } = props
  const editing = id !== undefined
  const title = editing ? 'Edit account' : 'Add account'
  const errorCount = Object.keys(errors).length
  return (
    <Layout title={title} current="accounts">
      <a class="kembali" href="/accounts">
        Back to Accounts
      </a>
      <h1>{title}</h1>
      {errorCount > 0 && (
        <p class="salah" role="alert">
          Not saved. {errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} fixing.
        </p>
      )}
      <form class="isian kartu" method="post" action={editing ? `/accounts/${id}` : '/accounts'}>
        <Field
          name="nama"
          label="Name"
          hint={'Write it the way you write it in "Paid with" on transactions. Upper and lower case do not matter.'}
          error={errors.nama}
        >
          {(attrs) => <input type="text" autocomplete="off" required maxlength={100} value={values.nama} {...attrs} />}
        </Field>
        {/* Tanpa inputmode="numeric": beberapa papan angka di HP tidak punya tanda minus. */}
        <Field
          name="saldo_awal"
          label="Opening balance"
          hint="What the account held before the transactions you record here. Empty means zero. Start with a minus sign for a card that owes money."
          error={errors.saldo_awal}
        >
          {(attrs) => <input type="text" autocomplete="off" value={values.saldo_awal} {...attrs} />}
        </Field>
        <p class="aksi">
          <button class="tombol" type="submit">
            {editing ? 'Save changes' : 'Save account'}
          </button>
        </p>
      </form>
    </Layout>
  )
}
