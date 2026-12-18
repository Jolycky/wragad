# Design: an expense tracker fed by transaction emails

Status: first draft, 6 December 2026. The project's working name is now Wragad. This document still calls it "the tracker".

Note: sections 3, 4, and 6 were written for the Cloudflare path. The owner later chose a local version with Docker. What changed is in `07-rencana-lokal.md`. The other sections still apply.

## 1. The problem and the business case

Logging expenses by hand fails because people forget. Banks and e-wallets already send proof of every transaction, so the data exists. It is just scattered.

That proof shows up in three places:

| Source | Can it be collected automatically? | Notes |
|---|---|---|
| Push notifications on the phone | Android yes, iOS no | iOS does not let an app read other apps' notifications. On Android you need a native app with a special permission. |
| SMS | Android yes, iOS no | Indonesian banks send per-transaction SMS less and less. |
| Email | Yes, on every device | Email is already on a server, so no phone app is needed. It can be forwarded automatically with a filter. |

Email was chosen because it does not depend on the phone and does not need a native app.

The biggest risk in this project is not technical: not every transaction produces an email. QRIS payments from mobile banking often show up only as a notification. Before writing code, check what percentage of your transactions have an email. If it is under half, this design needs a second source (section 8).

## 2. Similar apps worth studying

Star counts were taken from the GitHub API on 6 December 2026.

### Large finance apps (to learn data models and UI)

| Project | Stars | License | What is worth studying |
|---|---|---|---|
| [Actual Budget](https://github.com/actualbudget/actual) | 30,712 | MIT | Local-first, automatic categorization rules, a dense transaction list UI. |
| [Firefly III](https://github.com/firefly-iii/firefly-iii) | 25,409 | AGPL-3.0 | Double-entry account model, "rules" for categorization, an importer separate from the core app. |
| [Sure](https://github.com/we-promise/sure) | 19,172 | AGPL-3.0 | Community continuation of Maybe Finance. An example of a personal finance dashboard. |
| [ezBookkeeping](https://github.com/mayswind/ezbookkeeping) | 6,220 | MIT | Lightweight, a single binary, phone-friendly. Closest to the scale of this project. |
| [Cashew](https://github.com/jameskokoska/Cashew) | 4,861 | GPL-3.0 | Phone app, fast manual entry. Good for interaction ideas. |

None of these five reads transaction emails. They rely on CSV import or bank aggregators that are not available in Indonesia. That is the gap this project fills.

### Projects that read email, SMS, or notifications (to learn ingest)

| Project | Stars | How it works |
|---|---|---|
| [PennyWise AI](https://github.com/sarim2000/pennywiseai-tracker) | 635 | Android, reads bank SMS on the device. Has a set of per-bank parsers, and its parser structure is worth copying. |
| [Biyete](https://github.com/NinjasCL/biyete) | 10 | A Google Apps Script that reads Gmail and writes to Sheets. Small, you can read all of it in 15 minutes. |
| [Sage](https://github.com/katefike/sage) | 5 | Its own mail server (postfix/dovecot) to receive bank alert emails. An example of a path that is too heavy for us. |
| [AutoSpendTracker](https://github.com/BabakBar/AutoSpendTracker) | 3 | Gmail API + AI for extraction, results go to Sheets. |
| [ExpenseCC](https://github.com/jojoclt/ExpenseCC) | not checked | Android NotificationListenerService with a regex per bank app. A reference if we later add a notification source. |

Lesson: the email-reading projects are all small and tied to one bank's format. Nothing is "ready to use" for Indonesian banks, so you have to write the parsers yourself. That is normal, and it is the learning part.

### Commercial products in Indonesia

BCA has Catatan Finansial in myBCA, Jago logs automatically through Kantong, and Finku and Moni connect several banks and e-wallets. All of them are locked to one bank or require handing your credentials to a third party. This tracker differs in two ways: it works across banks, and the data stays in your hands.

## 3. MCP or webhook?

These are not equal options, because they answer different questions.

A webhook is how another system tells your app that something happened. The direction is inbound (push), and it runs by itself with nobody waiting.

MCP is how an AI (for example Claude) calls functions in your app. It is pull-based: it only runs when an active AI session asks for it.

For logging a transaction when an email arrives, MCP does not fit: a Claude session would have to stay alive all the time, and every email would cost tokens. A webhook fits: free, instant, no AI needed.

**Decision: ingest through the push path (email goes straight into the app). MCP becomes an optional feature in the final phase, for asking questions about the data, not for filling it.**

An example of how MCP would be used later: in Claude you type "how much did I spend eating out this month?" and Claude calls the `ringkas_pengeluaran` tool on your MCP server.

### Four ways email can reach the app

| Option | Push/poll | Cost | Complexity | Verdict |
|---|---|---|---|---|
| A. Cloudflare Email Routing + Email Worker | Push | Free | Low, but needs a domain on Cloudflare | **Main** |
| B. Google Apps Script reads a Gmail label, then POSTs to the webhook | Poll, every 5 to 15 minutes | Free | Low, no domain | **Fallback** |
| C. An inbound service (Postmark, Mailgun) that POSTs to the webhook | Push | Paid after the quota | Low | Not used, still compatible |
| D. Gmail API `users.watch` + Pub/Sub | Push | Free | High | Rejected |

Why D was rejected: the Gmail scope is "restricted", it needs Pub/Sub, `watch` has to be renewed at least every 7 days, and the notification only says "something changed", so you still have to call `history.list`. Too many moving parts for one user.

Options A and B enter through the same function in the app. A goes through the `email()` handler, B and C through the `POST /webhooks/email` endpoint. So the "option 2" you asked for is covered without writing two systems.

## 4. Architecture

```mermaid
flowchart LR
  bank[Bank / e-wallet] -->|transaction email| gmail[Your Gmail]
  gmail -->|filter: auto-forward| cf[Ingest address on your domain]
  cf -->|email handler| ingest
  gas[Apps Script, fallback] -->|POST /webhooks/email| ingest
  subgraph Worker [One Cloudflare Worker]
    ingest[1. Store the raw email] --> parse[2. Pick a parser, extract]
    parse --> store[3. Store the transaction]
    web[Web pages]
  end
  store --> db[(D1 / SQLite)]
  ingest --> db
  web --> db
  kamu[You in the browser] --> web
```

The flow has three steps, and the order matters:

1. **Store raw first.** The email is stored whole before anything else happens to it. If a parser is wrong, the original data is not lost and can be parsed again.
2. **Parse.** Each bank has one parser file. A parser takes an email and returns a transaction or `null`.
3. **Store the transaction.** Parsed transactions have status `perlu_ditinjau` until you confirm them. Failed ones stay visible on screen, they do not disappear silently.

### Suggested stack

| Part | Choice | Reason |
|---|---|---|
| Runtime | Cloudflare Workers | The email and HTTP handlers live in one deploy. |
| Framework | Hono, HTML rendered on the server (`hono/jsx`) | One language, no separate frontend build, few files. |
| Database | D1 (SQLite) | Enough for one person, can be exported as a single file. |
| Email (MIME) parser | `postal-mime` | Widely used on Workers. |
| Login | Cloudflare Access | Zero auth code. For financial data, it is safer not to write your own login. |
| Tests | Vitest + real emails that have been anonymized | Parsers are the part that breaks most often. |

This is a suggestion, not a requirement. If you are already comfortable with another stack (Laravel, Next.js, Go), use it and ingest with option B or C. The three-step architecture above still applies.

A limit to know about: the free Workers plan gives 10 ms of CPU per request. Parsing a large HTML email can go over that. If it does, the options are moving to the paid plan (USD 5 per month) or simplifying the parsing. Measure it in phase 1, do not plan for it now.

### Data model

Three tables to start with:

```
email_mentah
  id, message_id (unik), diterima_pada, pengirim, subjek,
  isi_teks, isi_html, status (baru | terparse | gagal | diabaikan), pesan_error

transaksi
  id, email_mentah_id, terjadi_pada (UTC), jumlah (integer, rupiah),
  arah (keluar | masuk), merchant, akun, kategori_id,
  status (perlu_ditinjau | dikonfirmasi), catatan, kunci_dedup (unik)

kategori
  id, nama
```

Three data rules:

- Money is stored as integer rupiah, never as a float.
- Time is stored in UTC and shown in WIB.
- `message_id` and `kunci_dedup` are unique, so an email sent twice does not become two transactions (see "idempotency" in the glossary).

### Security

- The ingest address is secret and random (not `transaksi@yourdomain`).
- The email handler only accepts email forwarded from your Gmail address.
- The webhook endpoint checks a secret in a header. Without the secret, reject with 401.
- The web pages sit behind Cloudflare Access.
- Test emails are anonymized before they go into git (account numbers, names, balances).

## 5. Screens

Each screen is built from one decision you make there, not from a generic dashboard template.

| Screen | User decision | Main content |
|---|---|---|
| Review | "Is this transaction right or not?" | The queue of `perlu_ditinjau` transactions and emails that failed to parse. This is the opening screen. |
| Transactions | "Where is my money going?" | A list by day, month and category filters, edit in place. |
| Overview | "Am I still OK this month?" | Total spent, breakdown by category. No charts until there is a question a chart answers better than numbers. |
| Sources | "Is the system still running?" | When the last email arrived, which parser failed, a re-parse button. |

Each screen has three states written out clearly: empty (why it is empty and what the next step is), loading, and failed (what failed and what to do).

There is no visual direction yet. See `03-pedoman-desain.md`, section "Design direction".

## 6. Phases

Each phase produces something that runs and can be tried. Do not start the next phase before the current one has been used with real data.

| Phase | Result | What you learn |
|---|---|---|
| 0. Preparation (you, by hand) | List of banks, sample emails, domain, `DESIGN.md` | Understanding the data before designing |
| 1. Ingest path | Email forwarded from Gmail shows up on one page that lists raw emails | Email routing, webhooks, MIME, deploying a Worker, D1 |
| 2. One parser | One bank parsed into transactions, with tests | Regex, fixture tests, idempotency |
| 3. Core screens | Review, Transactions, Overview | Server-side HTML, accessibility, empty/failed states |
| 4. Expansion | Parsers for other banks, automatic category rules, CSV export | The open-closed principle in practice |
| 5. Optional | MCP server, Android notification source, LLM fallback | MCP, tool calling |

Phase 1 deliberately has no parser. The goal is to prove one path end to end first (see "walking skeleton" in the glossary).

## 7. What we deliberately do not build

- Multiple users, registration, roles.
- Savings goals, investments. (Budgets were on this list until 18 December 2026, when the owner chose them; see `19-spec-budgets-notifications.md`.)
- Double-entry accounting.
- Queues, microservices, event bus. One Worker and one database are enough.
- AI categorization in the early phases. A rule like "merchant contains X, so category Y" is cheaper and you can debug it yourself.

If one of these is needed later, write down the reason in `privat/jurnal.md` before building it.

## 8. If email alone is not enough

Since the app already has a webhook endpoint, other sources only need to send to it:

- **Android notifications without building an app.** Automation apps like MacroDroid or Tasker can trigger an action when a notification from a specific app appears, then send its content over HTTP to the webhook. A notification parser is written like an email parser.
- **iOS.** There is no official way to read other apps' notifications. The realistic option: quick manual entry through Shortcuts that calls the webhook.
- **Account statements.** Upload a statement CSV or PDF once a month to fill in what was missed.

All of this is phase 5. Do not work on it before the phase 0 data shows it is really needed.

## 9. Decisions still open

1. Stack: use the suggestion (Workers + Hono + D1) or a stack you already know?
2. Do you have a domain you can manage on Cloudflare? If not, start with option B.
3. Which banks and e-wallets get the first parser? Pick the one that sends the most email.
4. Visual direction (see the design guidelines).

Decided 18 December 2026: the interface language. Instead of Indonesian only or two languages, the interface and the documents are in English only.
