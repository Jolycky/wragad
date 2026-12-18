import type { ReadSummary } from './ai.js'
import { formatRupiah } from './money.js'
import type { StoredEmail, Transaction } from './store.js'
import { AI_PROBLEMS, count, EmptyState, formatDay, formatTime, Layout } from './web.js'
import { Amount } from './web-transaksi.js'

export type ReviewNotice = { kind: 'confirmed' } | { kind: 'restored' } | { kind: 'deleted'; id: number }

export type ReviewView = {
  unconfirmed: Transaction[]
  failed: StoredEmail[]
  // Email Belum diproses yang menunggu dibaca.
  pending: number
  // Nama model kalau pembaca AI dinyalakan.
  aiModel: string | null
  summary?: ReadSummary
  notice?: ReviewNotice
}

function NoticeBox(props: { notice: ReviewNotice }) {
  const n = props.notice
  return (
    <div class="kabar" role="status">
      {n.kind === 'confirmed' && <p>Transaction confirmed. It is now counted.</p>}
      {n.kind === 'restored' && <p>Transaction moved back to Review.</p>}
      {n.kind === 'deleted' && (
        <>
          <p>Transaction removed from Review.</p>
          <form method="post" action={`/transactions/${n.id}/restore`}>
            <input type="hidden" name="from" value="review" />
            <button class="tombol kedua" type="submit">
              Undo
            </button>
          </form>
        </>
      )}
    </div>
  )
}

// Hasil baca terakhir, jumlah email yang menunggu, dan tombol baca. Tanpa AI, yang tampil hanya keterangan.
function ReadBox(props: { view: ReviewView }) {
  const { pending, aiModel, summary } = props.view
  if (!aiModel) {
    if (pending === 0) return null
    return (
      <div class="kabar tarik" role="status">
        <p>
          Waiting to be read: {count(pending, 'email')}. The AI reader is off, so record them by hand from each email's page.
          How to turn on the AI reader is in the README, section "AI reader (optional)".
        </p>
      </div>
    )
  }
  const stopped = summary?.stopped ?? null
  return (
    <div class={stopped ? 'kabar tarik gagal' : 'kabar tarik'} role="status">
      {summary && (
        <p>
          Last read: {count(summary.added, 'email became a transaction', 'emails became transactions')},{' '}
          {count(summary.skipped, 'email was not a transaction', 'emails were not transactions')},{' '}
          {count(summary.failed, "email couldn't be read", "emails couldn't be read")}.
          {stopped && ` Stopped partway. ${AI_PROBLEMS[stopped]}`}
        </p>
      )}
      <p>
        {pending === 0
          ? `No emails are waiting to be read by ${aiModel}.`
          : `${count(pending, 'email')} waiting to be read by ${aiModel}. Each read handles at most 10.`}
      </p>
      {pending > 0 && (
        <form method="post" action="/review/read">
          <button class={props.view.unconfirmed.length === 0 ? 'tombol' : 'tombol kedua'} type="submit">
            {stopped ? 'Try reading again' : 'Read waiting emails'}
          </button>
        </form>
      )}
    </div>
  )
}

// Satu transaksi yang perlu dicek, dengan tiga aksinya. Nama dan jumlah ikut dibacakan di tiap tombol,
// supaya pembaca layar tahu tombol itu milik baris yang mana.
function ReviewRow(props: { t: Transaction }) {
  const { t } = props
  const label = `${t.merchant}, ${t.direction === 'keluar' ? 'expense' : 'income'} ${formatRupiah(t.amount)}`
  return (
    <li class="cek">
      <div class="cek-isi">
        <span class="subjek">{t.merchant}</span>
        <Amount t={t} />
        <span class="pengirim">
          {[`${formatDay(t.occurredAt)}, ${formatTime(t.occurredAt)}`, t.account].filter(Boolean).join(', ')}
        </span>
        {t.emailId !== null && (
          <a class="asal" href={`/email/${t.emailId}`}>
            View source email<span class="sr">: {t.merchant}</span>
          </a>
        )}
      </div>
      <div class="aksi">
        <form method="post" action={`/transactions/${t.id}/confirm`}>
          <button class="tombol" type="submit">
            Confirm<span class="sr">: {label}</span>
          </button>
        </form>
        <a href={`/transactions/${t.id}?from=review`}>
          Edit<span class="sr">: {label}</span>
        </a>
        <form method="post" action={`/transactions/${t.id}/delete`}>
          <input type="hidden" name="from" value="review" />
          <button class="tombol kedua" type="submit">
            Not a transaction<span class="sr">: {label}</span>
          </button>
        </form>
      </div>
    </li>
  )
}

export function reviewPage(view: ReviewView) {
  const { unconfirmed, failed, pending, aiModel } = view
  return (
    <Layout title="Review" current="review">
      <h1>Review</h1>
      <p class="ringkas">Transactions read from email wait here until you check them. Unchecked ones are not counted.</p>
      {view.notice && <NoticeBox notice={view.notice} />}
      <ReadBox view={view} />

      <section class="kartu">
        <header class="kartu-kepala">
          <h2>Needs review</h2>
          <span class="jam">{count(unconfirmed.length, 'transaction')}</span>
        </header>
        {unconfirmed.length === 0 ? (
          <div class="isi">
            {aiModel && pending > 0 ? (
              <EmptyState title="Nothing to review" as="h3">
                <p>Not read yet: {count(pending, 'email')}. The results appear here after you press the read button above.</p>
              </EmptyState>
            ) : (
              <EmptyState title="Nothing to review" as="h3" action={{ href: '/inbox', label: 'Open Inbox' }}>
                <p>Transactions read from email appear here before they are counted. Nothing is waiting to be checked right now.</p>
              </EmptyState>
            )}
          </div>
        ) : (
          <ul class="antrean">
            {unconfirmed.map((t) => (
              <ReviewRow t={t} />
            ))}
          </ul>
        )}
      </section>

      {failed.length > 0 && (
        <section class="kartu">
          <header class="kartu-kepala">
            <h2>Couldn't read</h2>
            <span class="jam">{count(failed.length, 'email')}</span>
          </header>
          <ul class="daftar">
            {failed.map((e) => (
              <li>
                <a href={`/email/${e.id}`}>
                  <span>
                    <span class="subjek">{e.subject || '(no subject)'}</span>
                    <span class="pengirim">{e.readNote ?? 'No reason was recorded.'}</span>
                  </span>
                  <span class="jam">{formatDay(e.receivedAt)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Layout>
  )
}
