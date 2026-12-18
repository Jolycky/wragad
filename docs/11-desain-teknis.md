# Technical design document

Status: 18 December 2026. Describes the system whose code is already on `main`. Things that are still planned are marked (planned), and their details are in `07-rencana-lokal.md`.

This document is for people who will read or change the code. It answers: what the system is made of, where data flows, and why it was built that way.

## 1. Summary

Wragad receives transaction emails, saves them whole, then shows them on a web page. Rule-based parsing of emails into transactions does not exist yet (planned, phase 2). The optional AI reader can already turn emails into transactions that wait on the Review screen.

One Node process, one SQLite file, one user. The same code can also run on Cloudflare Workers with D1.

| Item | Value |
|---|---|
| Language | TypeScript, run by Node 26 |
| Web framework | Hono, HTML rendered on the server with `hono/jsx` |
| Database | SQLite through `node:sqlite`, or D1 on Cloudflare |
| Runtime dependencies | `hono`, `@hono/node-server`, `postal-mime`, then `@modelcontextprotocol/sdk` and `zod` for the MCP endpoint, and `imapflow` for the Gmail sync (all three only loaded on the Node path) |
| JavaScript in the browser | None |
| Tests | 238, with Node's built-in test runner |

## 2. Goals and non-goals

**Goals**

- An incoming email is never lost, even if the parser is wrong later.
- The same email arriving twice is still one row.
- Other people can run it with one Docker command.
- One person can read all of the code and maintain it.

**Non-goals**

- Multiple users, login, or roles.
- Message queues, separate services, or a dedicated API for the UI.
- Being safe to expose to the internet. This app has no login and is only for `127.0.0.1`.

## 3. Structure

```mermaid
flowchart LR
    subgraph masuk[Entry points]
        node[node.ts: Docker and laptop]
        worker[worker.ts: Cloudflare]
    end
    subgraph inti[Core, does not know where it runs]
        app[app.ts: routes and guards]
        ingest[ingest.ts: check and save]
        web[web.tsx: pages]
        metrics[metrics.ts: counters]
        sync[sync.ts: pull email]
        gmail[gmail.ts: Google sign-in]
        ai[ai.ts: AI reader]
    end
    subgraph simpan[Storage]
        store[store.ts: types and SQL]
        sqlite[store-sqlite.ts]
        d1[store-d1.ts]
    end
    node --> app
    worker --> app
    worker --> ingest
    node --> sync
    node --> gmail
    node --> ai
    app --> ai
    app --> gmail
    gmail --> store
    ai --> store
    sync --> ingest
    app --> ingest
    app --> web
    app --> metrics
    ingest --> store
    app --> store
    store --- sqlite
    store --- d1
```

The rule that keeps this structure: the core does not read `process.env` and does not know which database is used. The entry point reads the settings, opens the storage, then hands it to `createApp` as `Deps`.

| File | Job | Must not |
|---|---|---|
| `src/node.ts` | Read the environment, open SQLite, run the server, handle SIGTERM | Hold business rules |
| `src/worker.ts` | `fetch` and `email` entry points for Workers, parse MIME | Be used on the Docker path |
| `src/app.ts` | Routes, host check, security headers, size limits, secret, error pages | Touch SQL |
| `src/ingest.ts` | Check the email's shape, trim columns, save | Know about HTTP |
| `src/store.ts` | The `Store` type, all SQL, and its one implementation on top of the `Db` type | Know which database is running |
| `src/store-sqlite.ts` | `Db` adapter for SQLite and the migration runner | Hold app SQL |
| `src/store-d1.ts` | `Db` adapter for D1 | Hold app SQL |
| `src/web.tsx` | Page frame, stylesheet, email pages | Fetch data itself |
| `src/web-transaksi.tsx` | Transactions page, form, Overview | Fetch data itself |
| `src/routes-transaksi.ts` | Transaction and Overview routes | Touch SQL |
| `src/providers.ts` | Default providers, `classify`, and the provider form checker | Touch the network |
| `src/mcp.ts` | The MCP server and its five tools. The only file that loads the MCP SDK | Call any AI model |
| `src/sync.ts` | Runs one sync: picks emails not yet saved, downloads them, hands them to `ingest`, records the result | Know about IMAP |
| `src/imap.ts` | Read-only IMAP session. The only file that loads `imapflow` | Write anything to the mailbox |
| `src/gmail.ts` | The Google sign-in for the pull: start and finish the sign-in (OAuth with PKCE), keep the client, address and refresh token in the `settings` table, ask for a fresh access token before each pull, revoke on disconnect. It is handed `fetch` and the IMAP opener, so tests use fakes | Know about HTML or routes, or keep the access token |
| `src/routes-gmail.ts` | The three Gmail routes: connect, return from Google, disconnect | Touch SQL |
| `src/ai.ts` | The prompt to the model, checking its answer with the form rules, recording the result as a Needs review transaction | Mark an email failed because the model could not be reached |
| `src/routes-tinjau.ts`, `src/web-tinjau.tsx` | Routes and page for the Review screen, the read button, the Confirm button | Touch SQL |
| `src/routes-pengaturan.ts`, `src/web-pengaturan.tsx` | Routes and pages for Senders and Settings | Store secrets |
| `src/web-kategori.tsx` | The fixed list of category icons and colours, and the category chip | Touch the database |
| `src/routes-akun.ts`, `src/web-akun.tsx` | Routes and pages for Accounts: list with balances, add, edit | Store a balance |
| `src/routes-anggaran.ts`, `src/web-anggaran.tsx` | Routes and pages for Budgets and Notifications | Store what was spent |
| `src/notifikasi.ts` | Builds the notification list from budgets, Review, and failed emails, and remembers what was dismissed | Push anything outside the app |
| `src/transaksi-form.ts` | Checks form input. A pure function | Touch the database |
| `src/money.ts`, `src/waktu.ts` | Read and write rupiah, convert WIB to UTC, month ranges | Depend on the computer clock |
| `src/metrics.ts` | In-memory counters, Prometheus text format | Store email contents |

## 4. Data

Seven tables. `email_mentah` is created by `migrations/0001_email_mentah.sql`, `transaksi` and `kategori` by `migrations/0002_transaksi.sql`, `penyedia` and `pengaturan` by `migrations/0003_penyedia_pengaturan.sql`. Columns were added later by `0004_catatan_baca.sql` and `0005_kategori_tampilan.sql`. `akun` is created by `migrations/0006_akun.sql`, `anggaran` by `migrations/0007_anggaran.sql`.

**email_mentah**

| Column | Type | Content |
|---|---|---|
| `id` | integer, primary key | |
| `message_id` | text, unique | Idempotency key |
| `diterima_pada` | text | UTC, ISO 8601 |
| `pengirim` | text | From the From header |
| `pengirim_amplop` | text, nullable | Sender at the SMTP level |
| `subjek` | text, nullable | |
| `isi_teks`, `isi_html` | text, nullable | Left empty if together they are over 1,000,000 characters |
| `header_json` | text, nullable | Left empty if over 100,000 characters |
| `ukuran` | integer | Number of body characters |
| `status` | text, default `baru` | `baru` or `diabaikan`, set by the provider rules when the email arrives. `terparse` and `gagal` are used once there is an email body reader |
| `catatan_baca` | text, nullable | Why the status is what it is: the reason it couldn't be read, the reason the AI judged it not a transaction, or who read it. Empty for emails that have never been read |

**transaksi**

| Column | Type | Content |
|---|---|---|
| `id` | integer, primary key | |
| `email_mentah_id` | integer, nullable | The source email. Empty for ones added manually |
| `terjadi_pada` | text | UTC, ISO 8601 |
| `jumlah` | integer, above zero | Whole rupiah, always positive |
| `arah` | text | `keluar` or `masuk` |
| `merchant` | text | The merchant or person |
| `akun` | text, nullable | What it was paid with |
| `kategori_id` | integer, nullable | Points to `kategori` |
| `status` | text, default `dikonfirmasi` | `perlu_ditinjau` is used now by the AI reader, and later by the rule parsers |
| `catatan` | text, nullable | |
| `sumber` | text | `manual`, `mcp`, or `email` |
| `kunci_dedup` | text, unique, nullable | Prevents the same transaction from being recorded twice |
| `dibuat_pada` | text | UTC |
| `dihapus_pada` | text, nullable | Filled means deleted and still restorable |

`akun` holds `id`, a `nama` that is unique without regard to case, `saldo_awal` (whole rupiah, may be negative), and `dibuat_pada`. It is linked to transactions by name, not by ID: a transaction belongs to an account when its `akun` text matches, ignoring case. The balance is counted on every read (docs/18-spec-accounts.md).

`anggaran` holds `id`, a unique `kategori_id`, `jumlah` (the monthly limit, whole rupiah above zero), and `dibuat_pada`. What was spent is counted on every read. Dismissed notifications are not a table: they live in `pengaturan` under `notifikasi_tutup` as JSON (docs/19-spec-budgets-notifications.md).

`kategori` holds `id`, a unique `nama`, and since `migrations/0005_kategori_tampilan.sql` an icon `ikon` (text from the fixed list in `src/web-kategori.tsx`) and a colour `warna` (1 to 7). Both may be empty; the screen then uses the tag icon and a colour from the ID.

**penyedia**

| Column | Type | Content |
|---|---|---|
| `id` | integer, primary key | |
| `nama` | text | Bank or wallet name |
| `domain` | text, unique | Sender domain, lowercase. Its subdomains are recognized too |
| `kata_terima` | text | Comma separated. Empty means every subject is accepted |
| `kata_tolak` | text | Comma separated |
| `aktif` | integer 0 or 1 | |

`pengaturan` holds `kunci` and `nilai` pairs: the display name, a flag that the default providers have been installed once, the dismissed notifications, the result of the last pull, and the Gmail sign-in (`gmail_client_id`, `gmail_client_rahasia`, `gmail_alamat`, `gmail_token_segar`, `gmail_masuk_tertunda`). There is no new migration for it: an empty value means the key is not set. The Gmail client secret and refresh token are the one exception to "secrets never go into this table", because the owner asked for a button instead of a file ([document 21](21-spec-gmail-connect.md)). The webhook secret, the MCP token, and the AI key still never go into it.

When an email arrives, `classify` in `src/providers.ts` gives it the status `baru` if the sender is an active provider and the subject passes, otherwise `diabaikan`. Ignored emails are still saved whole, so a wrong rule does not lose data.

`CHECK` constraints and foreign keys live in the database, not only in the form, so other entry points such as MCP cannot insert badly shaped data.

Data rules:

- Time is stored in UTC and shown in WIB.
- Money is stored as integer rupiah. `src/money.ts` rejects commas and fractions when reading what people type.
- The schema only changes through a new file in `migrations/`. On SQLite each file runs in one transaction and is recorded in the `_migrasi` table. On D1 migrations are run by `wrangler`.

## 5. Interface

| Route | Content | Guard |
|---|---|---|
| `GET /` | Overview, the home page: expense and income totals, breakdown per category, latest transactions. `?month=` picks the month | Host |
| `GET /inbox` | List of the 50 newest emails, grouped per day, with the last sync notice | Host |
| `GET /more` | The pages that do not fit in the phone tab bar | Host |
| `POST /sync` | Pull emails from Gmail now. Node path only, and only exists while Gmail is connected | Host, form origin |
| `GET /email/:id` | Detail of one email | Host |
| `GET /sehat` | The text `hidup`. Used to check that the app is running. This is the one route intentionally left in Indonesian | Host |
| `GET /metrics` | Counters for Prometheus. Node path only | Host |
| `POST /webhooks/email` | Receives one email as JSON | Host, 5 MB limit, secret |
| `GET /transactions?month=` | List of transactions for one WIB month | Host |
| `GET /transactions/new`, `POST /transactions` | Add form and saving it | Host, form origin, 20 KB limit |
| `GET /transactions/:id`, `POST /transactions/:id` | Edit form and saving it | Same |
| `POST /transactions/:id/delete`, `/restore` | Mark as deleted and bring it back | Same |
| `GET /overview?month=` | Redirects (301) to `/` with the same month | Host |
| `GET /sources`, `GET /sources/new`, `GET /sources/:id` | Provider list, email counts per status, its form | Host |
| `POST /sources`, `POST /sources/:id`, `POST /sources/defaults` | Add, edit, and reinstall default providers | Host, form origin, 20 KB limit |
| `GET /settings` | Display name, the Gmail card (Node path only), and category list. `?gmail=` shows the result of the last Gmail step | Host |
| `POST /gmail/connect` | Save the Google client (ID and secret), then send the browser to Google. Node path only | Host, form origin, 20 KB limit |
| `GET /gmail/callback` | Where Google sends the owner back. Checks `state`, exchanges the code, saves the address and refresh token, then returns to Settings. Node path only | Host, `state` |
| `POST /gmail/disconnect` | Revoke the token at Google, then remove the address and token. Node path only | Host, form origin, 20 KB limit |
| `GET /settings/categories/:id` | Edit one category: name, icon, colour | Host |
| `GET /accounts`, `/accounts/new`, `/accounts/:id` | Accounts with balances, the add form (`?name=` fills the name), the edit form | Host |
| `GET /budgets`, `/budgets/new`, `/budgets/:id` | Budgets for one month (`?month=`), the add form, the edit form | Host |
| `POST /budgets`, `/budgets/:id`, `/budgets/:id/delete` | Add a budget, change its limit, remove it | Host, form origin, 20 KB limit |
| `GET /notifications`, `POST /notifications/dismiss` | The notification list, and dismissing one by its key | Host; the POST also form origin, 20 KB limit |
| `POST /accounts`, `/accounts/:id` | Add an account, save its name and opening balance. A rename also renames the account text on its transactions: transactions first, the account second, without a database transaction. If the second write fails, saving the same form again finishes it | Host, form origin, 20 KB limit |
| `POST /mcp` | MCP endpoint for AI clients: five tools to read and record. Node path only, and only exists if `MCP_TOKEN` is set | Host, 1 MB limit, token |
| `POST /settings/name`, `/settings/categories`, `/settings/categories/:id` | Save the name, add a category, save a category's name, icon, and colour | Host, form origin, 20 KB limit |

"Host" means the name in the Host header must be `localhost`, `127.0.0.1`, `[::1]`, or one listed in `ALLOWED_HOSTS`.

**Webhook contract**

Request: header `Authorization: Bearer <WEBHOOK_SECRET>` and a JSON body.

| Field | Required | Note |
|---|---|---|
| `messageId` | Yes | Trimmed to 1000 characters |
| `from` | Yes | Trimmed to 1000 characters |
| `envelopeFrom`, `subject` | No | Text |
| `text`, `html` | No | Text |
| `headers` | No | Object with text values only |

| Response | Meaning |
|---|---|
| 200 `{"status":"baru"}` | Saved |
| 200 `{"status":"ganda"}` | Already received, not saved again |
| 400 | Wrong JSON shape |
| 401 | Secret wrong, empty, or not set on the server |
| 413 | Body over 5 MB |
| 500 | Failed to save. Details only in the log |

## 6. Incoming email flow

```mermaid
sequenceDiagram
    participant P as Sender
    participant A as app.ts
    participant I as ingest.ts
    participant S as Store
    P->>A: POST /webhooks/email
    A->>A: check host, size, secret
    A->>I: parseIncoming(body)
    I-->>A: email or null
    A->>I: ingest(store, email)
    I->>I: trim columns, drop bodies that are too large
    I->>S: saveEmail
    S-->>I: true if new row
    I-->>A: new or duplicate
    A->>A: count in metrics
    A-->>P: 200 with status
```

On Cloudflare there is a second path: the `email` handler in `worker.ts` parses MIME with `postal-mime`, then calls the same `ingest`. Emails without a Message-ID get a SHA-256 fingerprint of their contents so they stay idempotent. The exception is an email over 5 MB without a Message-ID: its contents are not read, so its key is made from the sender and the current time, and the same email sent again is saved again.

## 7. Settings

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | production | `development` shows the real error message on the 500 page |
| `HOST` | `127.0.0.1` | Address to listen on |
| `PORT` | 8787 | |
| `DB_PATH` | `./data/wragad.db` | |
| `WEBHOOK_SECRET` | empty | Empty means the webhook rejects everything |
| `ALLOWED_HOSTS` | empty | Extra host names, comma separated |
| `SYNC_INTERVAL_MINUTES` | 15 | Gap between automatic syncs. 0 means only through the button |
| `GOOGLE_BASE_URL` | empty | Only for tests: points the three Google addresses (sign-in, token, revoke) at a fake server on this computer. Never set it for real use. Only `127.0.0.1`, `localhost`, and `[::1]` are accepted, and any other value stops the app at startup, so a wrong value cannot send the client secret or the token to another host |
| `SYNC_SINCE_DAYS` | 30 | How far back to look for email |
| `MCP_TOKEN` | empty | MCP endpoint token, at least 32 characters |
| `AI_BASE_URL`, `AI_MODEL` | empty | Chat completions address and model name. If either is empty, the AI reader is off |
| `AI_API_KEY` | empty | Cloud provider key. May be empty for Ollama |
| `GRAFANA_ADMIN_PASSWORD` | empty | Only for the monitoring stack |

In Docker, `compose.yaml` sets `NODE_ENV`, `HOST`, `PORT`, and `DB_PATH` itself, so the `.env` values for those four only apply to `npm run dev`.

The Gmail account is not set here. It is connected with the Gmail card on the Settings page ([document 21](21-spec-gmail-connect.md)). `GMAIL_USER` and `GMAIL_APP_PASSWORD` from older versions are not read any more: if either is still set, the log says once that it is ignored. `IMAP_HOST` and `IMAP_PORT` are not read either, because the server is always `imap.gmail.com` on port 993 over TLS.

## 8. Security

The threat model: an app without login on its owner's computer, holding financial emails.

| Threat | Defense | Where |
|---|---|---|
| Opened from the network | Port bound to `127.0.0.1` | `compose.yaml`, `node.ts` |
| DNS rebinding | Host name is checked | `app.ts` |
| Scripts inside email contents | JSX's built-in escaping, then CSP `default-src 'none'` as a second layer | `web.tsx`, `app.ts` |
| Page placed inside another site's frame | `frame-ancestors 'none'` | `app.ts` |
| Huge request bodies | 5 MB limit before reading, per-column limits when saving | `app.ts`, `ingest.ts` |
| Guessing the secret from response time | Comparison through a SHA-256 hash | `app.ts` |
| Gmail sign-in data leaks (client secret, refresh token) | Kept in the `settings` table, never shown on a page (the secret field is empty once saved), never put in a URL, never written to the log. Google's error answers reach the log only as an error code, and failures are saved as their type only. The access token is asked for before every pull and not kept | `gmail.ts`, `routes-gmail.ts`, `sync.ts` |
| The return from Google is forged or replayed (login CSRF) | `state` is random, valid for one use and 10 minutes, and checked before anything else. The code is exchanged on the server with a PKCE verifier that never leaves it. An unknown `state` saves nothing | `gmail.ts` |
| A form is sent to another site | CSP `form-action` allows the app itself and `https://accounts.google.com`, which is the target of the Connect Gmail redirect. Chrome checks the redirect after a form too, so a host missing from the list would stop the sign-in (seen in a browser, see document 21) | `app.ts` |
| Puller changes the mailbox | Mailbox is opened read-only and contents are fetched without marking them read | `imap.ts` |
| Unauthorized MCP client reads or records | Token from `.env`, at least 32 characters, compared through SHA-256. Without a token, the endpoint does not exist | `node.ts` (token length), `app.ts` (comparison) |
| Email contents give orders to an AI client (prompt injection) | The `get_email` tool description calls email contents data. This is only advice for the client, not a guarantee | `mcp.ts` |
| Email contents give orders to the AI reader (prompt injection) | Not defended in the model. Results judged to be transactions always have the Needs review status and are not counted until confirmed. A "not a transaction" result is ignored right away, so a disguised transaction email can be missed, but it is still saved with its note. Bulk reading only takes Waiting to be read emails, which come from active providers. The "Read with AI" button on a single email page can read any email that is not yet Read on purpose, including ignored ones, because the owner chose it | `ai.ts`, `store.ts` |
| Email contents leak to a cloud provider | The AI reader is off by default. Local Ollama is supported. Headers and Message-ID are not sent. The target address is written to the log at startup | `node.ts`, `ai.ts` |
| API key leaks | Only read from the environment, only sent in a header, never to the log, database, or pages | `node.ts`, `ai.ts` |
| Form submitted from another site (CSRF) | The Origin or Sec-Fetch-Site header must be from the app itself | `app.ts` |
| Error details leak | The 500 page in production only holds a generic message | `app.ts` |
| Container compromised | Non-root user, read-only file system, all Linux capabilities dropped | `Dockerfile`, `compose.yaml` |

Not defended yet:

- The 403 response from the host check does not carry security headers, because that check runs first.
- The Gmail refresh token is not encrypted. Whoever can read `data/wragad.db` or the Docker volume can read the mailbox until the token is revoked (Disconnect, or removing Wragad at myaccount.google.com/permissions). Encrypting it would need a key stored somewhere else ([document 21](21-spec-gmail-connect.md)).
- The Gmail connection is wider than what Wragad does. IMAP only accepts the full-mailbox scope, so Google's consent screen says "read, compose, send, and permanently delete" while Wragad only runs read commands.

## 9. Monitoring

Optional, through `compose.pantau.yaml`: Prometheus scrapes `/metrics`, Alloy sends container logs to Loki, Grafana shows both. Details and the security cost are in `09-pemantauan.md`.

App logs right now are only startup, migration, and error lines. Email contents are never logged.

## 10. Testing

| Kind | Count | How |
|---|---|---|
| White box | 189 | Imports from `dist/`, in-memory fake storage or temporary SQLite |
| Black box | 49 | Runs `node dist/node.js` on a random port, only over HTTP |

CI on GitHub Actions runs lint, typecheck, build, and tests on every pull request. The list of cases is in `08-kasus-uji.md`. The UI is checked by hand following `10-spesifikasi-tampilan.md`.

Without automated tests: `worker.ts`, `store-d1.ts`, the Docker image, and the UI in the browser.

## 11. How it runs

| | Development | Production |
|---|---|---|
| Command | `npm run dev` | `docker compose up --build` |
| Address | `http://localhost:8788` | `http://localhost:8787` |
| Database | `./data/wragad.db` | Volume `wragad-data` |
| Error page | Real message | Generic message |

The image is built in three stages: compile, dependencies without development tools, then the runtime image without `npm`.

## 12. Decisions and their cost

| Decision | Reason | Cost |
|---|---|---|
| Save the raw email before parsing | The parser will be wrong at some point. The original data must be parseable again | Bigger database |
| HTML rendered on the server, no JavaScript | One language, few files, the CSP can be very strict | Every action reloads the page |
| One `Store` on top of a small `Db` adapter | Storage logic is written once. Only two functions differ between SQLite and D1 | The SQL must work for both, and the D1 path still has no automated tests |
| Delete by marking, not by removing the row | A mistaken delete can be undone without JavaScript | Deleted rows stay in the database file |
| Built-in `node:sqlite`, not a library | Zero native dependencies | Needs Node 26 |
| Hand-written `/metrics` | Three numbers do not need a library | No Node process metrics |
| Node's built-in test runner | Zero dependencies, tests written in plain JavaScript | Tests import from `dist/`, so a build must run first |
| No login | One user on their own computer | Must not be exposed to the network, and the host check becomes required |
| Metric counters in memory | Simple | Go back to zero on every restart, do not work on Workers |
| AI reader through `fetch` with the chat completions shape, without `response_format` and `temperature` | One way for four providers, no dependencies | The model is not forced to answer in JSON, so the answer is searched for and checked by the app. Answers can differ a little each time |
| AI read results are not counted until confirmed | The model can be wrong and can be tricked by email contents | One extra step for every transaction from email |
| Gmail sign-in is Google OAuth, and its data lives in the database, not in `.env` | The owner asked for a button instead of a file, and a refresh token only exists after the sign-in, so the app has to save it itself | The token sits unencrypted in the SQLite file. The owner must create a Google Cloud OAuth client once. In "Testing" status Google ends the sign-in after 7 days |
| The pull stays IMAP, signed in with an OAuth access token | The pull was already written and tested. Gmail's IMAP accepts the token (XOAUTH2) | IMAP only accepts the full-mailbox scope, so the consent screen is wider than what Wragad does |

## 13. Known limits

- The list only shows the 50 newest emails. There is no next page yet.
- `/email/0x1` is treated the same as `/email/1`, because the number is read with `Number()`.
- The "1 MB" limit for email bodies is actually counted in characters, not bytes. For Latin text the two are almost the same. For other scripts they can differ by several times.
- Loki does not delete old logs.
- The Cloudflare path is not tested by CI.
- The Gmail sync has only been tried against a fake IMAP server, and the Google sign-in only against a fake Google server. Neither has met the real Google.
- The tests never let the automatic pull run while Gmail is connected, because the pull would sign in to the real `imap.gmail.com` with a made-up address. The black box test BB-49 sets the interval to 0 for that reason, so what the timer does after a real connection is only read from the code.
- The pull button makes the page wait until the sync finishes. The limit of 100 new emails per sync is meant to keep it short, but how long it takes has never been measured against Gmail, and the summary list that is read first has no limit.
- The AI reader has only been tried with Ollama and the `gemma2:2b` model. That model obeyed injected instructions in made-up emails.
- The read button makes the page wait until reading finishes: at most ten emails, and no new email is taken after 90 seconds. One request is limited to 60 seconds, so at most about two and a half minutes. With a small local model, ten emails take about ten seconds. Model answers over 1 MB are not read.
- The email classifier notebook (`notebooks/`) is not run by CI, because it needs Python and personal data. CI only makes sure the notebook does not store output.
- All UI is still a draft until `DESIGN.md` is approved.

## 14. What comes next

The order is in `07-rencana-lokal.md`. The nearest items:

1. Try the Gmail sync against real Gmail, after the owner creates a Google OAuth client and connects Gmail on the Settings page (the steps are in the README).
2. The first parser as a pure function with masked fixtures (planned, phase 2).
3. Try the AI reader on real bank emails, with a bigger local model and with one cloud provider if the owner picks one.
