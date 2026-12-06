import type { Child } from 'hono/jsx'
import type { StoredEmail } from './store.js'
import { MAX_BODY_BYTES } from './ingest.js'

const SITE = 'Tracker pengeluaran'

// Dua warna netral dan satu aksen. Aksen hanya untuk tautan dan fokus.
// Font sistem: draf ini belum punya arah desain, dan angka harus cepat terbaca.
const css = `
:root {
  color-scheme: light dark;
  --bg: #ffffff; --fg: #1a1a1a; --muted: #595959;
  --line: #8a8a8a; --hover: #f2f2f2; --accent: #0b57a4;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #121212; --fg: #ededed; --muted: #a8a8a8;
    --line: #7a7a7a; --hover: #1f1f1f; --accent: #8ab4f8;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 1rem/1.5 system-ui, sans-serif; }
header, main, footer { max-width: 44rem; margin: 0 auto; padding: 1rem; }
header { display: flex; flex-wrap: wrap; gap: 0.25rem 1.5rem; align-items: baseline; border-bottom: 1px solid var(--line); }
.situs { margin: 0; font-weight: 600; }
footer { color: var(--muted); font-size: 0.875rem; }
h1 { font-size: 1.5rem; line-height: 1.25; margin: 1rem 0; overflow-wrap: anywhere; }
h2 { font-size: 1.125rem; margin: 2rem 0 0.5rem; }
a, summary { cursor: pointer; }
a { color: var(--accent); text-underline-offset: 0.15em; }
a:hover { text-decoration-thickness: 3px; }
a:active, summary:active { opacity: 0.7; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
nav a, .kembali, summary { display: inline-block; min-height: 44px; padding: 0.625rem 0; }
.draf { margin: 0 0 1.5rem; padding: 0.5rem 0.75rem; border: 1px solid var(--line); color: var(--muted); font-size: 0.875rem; }
.daftar { list-style: none; margin: 0; padding: 0; }
.daftar li { border-top: 1px solid var(--line); }
.daftar a { display: block; min-height: 44px; padding: 0.75rem 0.5rem; text-decoration: none; color: var(--fg); }
.daftar a:hover { background: var(--hover); }
.daftar a:hover .subjek { text-decoration: underline; text-decoration-thickness: 3px; }
.subjek { display: block; font-weight: 600; color: var(--accent); overflow-wrap: anywhere; }
.meta { display: block; color: var(--muted); font-size: 0.875rem; overflow-wrap: anywhere; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; overflow-wrap: anywhere; }
@media (max-width: 30rem) { dl { grid-template-columns: 1fr; } dd { margin-bottom: 0.5rem; } }
pre { margin: 0; padding: 0.75rem; border: 1px solid var(--line); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.875rem; }
`

const wib = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  dateStyle: 'medium',
  timeStyle: 'short',
})
const formatWib = (iso: string) => `${wib.format(new Date(iso))} WIB`

function Layout(props: { title: string; onList?: boolean; children: Child }) {
  return (
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${props.title} · ${SITE}`}</title>
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <header>
          <p class="situs">{SITE}</p>
          <nav aria-label="Utama">
            <a href="/" aria-current={props.onList ? 'page' : undefined}>
              Email masuk
            </a>
          </nav>
        </header>
        <main>
          <p class="draf">Draf tanpa arah desain. Tampilan akan berubah setelah DESIGN.md ditulis.</p>
          {props.children}
        </main>
        <footer>Fase 1: halaman ini hanya menampilkan email mentah, belum ada transaksi.</footer>
      </body>
    </html>
  )
}

export function listPage(emails: StoredEmail[]) {
  return (
    <Layout title="Email masuk" onList>
      <h1>Email masuk</h1>
      {emails.length === 0 ? (
        <p>Belum ada email. Teruskan satu email dari Gmail ke alamat ingest untuk mencobanya.</p>
      ) : (
        <ul class="daftar">
          {emails.map((e) => (
            <li>
              <a href={`/email/${e.id}`}>
                <span class="subjek">{e.subject || '(tanpa subjek)'}</span>
                <span class="meta">
                  {e.sender}, {formatWib(e.receivedAt)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  )
}

export function emailPage(e: StoredEmail) {
  const bodyDropped = e.text === null && e.html === null && (e.size ?? 0) > MAX_BODY_BYTES
  return (
    <Layout title={e.subject || '(tanpa subjek)'}>
      <a class="kembali" href="/">
        Kembali ke daftar email
      </a>
      <h1>{e.subject || '(tanpa subjek)'}</h1>
      <dl>
        <dt>Pengirim</dt>
        <dd>{e.sender}</dd>
        <dt>Pengirim amplop</dt>
        <dd>{e.envelopeSender || 'tidak ada'}</dd>
        <dt>Diterima</dt>
        <dd>{formatWib(e.receivedAt)}</dd>
        <dt>Message-ID</dt>
        <dd>{e.messageId}</dd>
        <dt>Ukuran isi</dt>
        <dd>{e.size ?? 0} karakter</dd>
        <dt>Status</dt>
        <dd>{e.status}</dd>
      </dl>

      <h2>Isi teks</h2>
      {bodyDropped ? (
        <p>Isi email tidak disimpan karena ukurannya di atas 1 MB.</p>
      ) : e.text ? (
        <pre>{e.text}</pre>
      ) : (
        <p>Email ini tidak punya versi teks.</p>
      )}

      {e.html && (
        <details>
          <summary>Sumber HTML</summary>
          <pre>{e.html}</pre>
        </details>
      )}
    </Layout>
  )
}

// Dipakai untuk 400, 404, dan 500. Menyebut apa yang gagal dan langkah berikutnya.
export function messagePage(title: string, what: string, next: string) {
  return (
    <Layout title={title}>
      <h1>{title}</h1>
      <p>{what}</p>
      <p>{next}</p>
      <a class="kembali" href="/">
        Kembali ke daftar email
      </a>
    </Layout>
  )
}
