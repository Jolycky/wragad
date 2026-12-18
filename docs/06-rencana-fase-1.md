# Phase 1 plan: the ingest path

Status: approved 6 December 2026. Steps 2 to 6 are done and tested on the laptop. Step 8 was partly done (database, Worker without an address, secret). After that the owner chose the local version, so steps 8 to 13 were replaced by `07-rencana-lokal.md`.

## Goal

One bank email forwarded from Gmail shows up on your web page, without you touching it. No parser, no transactions. This phase only proves the pipe is connected end to end.

## Done when

1. An email from SeaBank that arrives in Gmail shows up on the list page in less than a minute.
2. The same email sent twice still becomes one row.
3. The page cannot be opened without logging in, tested from an incognito window.
4. `POST /webhooks/email` without the secret gets 401, with the secret gets 200.
5. CPU time per email is visible in the Cloudflare log, and we know whether the free plan is enough.
6. You can explain the flow in three sentences without opening the code.

## What gets built

```
src/
  index.ts        email() and fetch() handlers, Hono routes
  ingest.ts       one function: take an already parsed email, store it
  db.ts           three queries: store, list, get one
  web.tsx         two pages: list and detail
migrations/
  0001_email_mentah.sql
wrangler.jsonc
package.json
```

Seven files. Dependencies: `hono` and `postal-mime`. Development tools: `wrangler` and `typescript`.

### Two doors, one function

```
email() handler ──┐
                  ├──> ingest(email) ──> D1
POST /webhooks/email ─┘
```

The `email()` handler parses the MIME with `postal-mime`, then calls `ingest`. The webhook endpoint receives JSON in the same shape, checks the secret in a header, then calls the same `ingest`. This is the adapter pattern from the glossary.

The webhook door is built now even though nothing uses it yet, for two reasons: it is the easiest way to try ingest from the laptop with `curl`, and by building it you see for yourself what a webhook is.

### Table

```sql
CREATE TABLE email_mentah (
  id            INTEGER PRIMARY KEY,
  message_id    TEXT NOT NULL UNIQUE,
  diterima_pada TEXT NOT NULL,      -- UTC, ISO 8601
  pengirim      TEXT NOT NULL,      -- from the From header
  pengirim_amplop TEXT,             -- sender at the SMTP level
  subjek        TEXT,
  isi_teks      TEXT,
  isi_html      TEXT,
  header_json   TEXT,
  ukuran        INTEGER,
  status        TEXT NOT NULL DEFAULT 'baru'
);
```

Idempotency is handled by the database: `INSERT ... ON CONFLICT(message_id) DO NOTHING`. There is no code that checks "does it already exist or not".

### Pages

| Route | Content |
|---|---|
| `/` | List of emails, newest on top: time (WIB), sender, subject. |
| `/email/:id` | One email: the important headers and the text body. HTML is shown as source text, not rendered. |

Email HTML is not rendered because email is input from outside. Rendering someone else's HTML on your page opens a security hole, and for this phase you actually need to see the source.

`DESIGN.md` does not exist yet, so both pages have draft status without a direction and are labeled that way on the page, with dial ENERGY 1 / RHYTHM 1 / MOTION 1. Rules that still apply in full: the three states (empty, loading, failed), contrast, keyboard, and the phone layout.

The empty state on the list page explains the next step: "No emails yet. Forward one email from Gmail to the ingest address to try it."

## Four small decisions

| Decision | Reason | Rejected |
|---|---|---|
| Store text, HTML, and headers. Attachments are dropped | Enough to parse again. D1 rows have a size limit, and the ShopeePay PDF attachment is about 200 KB | Storing the raw MIME in R2 |
| Emails over 1 MB only have their metadata stored | Bank emails are a dozen or so KB. Large ones are almost certainly not transactions | |
| No automated tests in this phase yet | What can go wrong here is configuration, not logic. Tests start in phase 2 together with the parser | Setting up a Workers test framework now |
| The `workers.dev` domain is turned off, only your domain is active | Cloudflare Access only guards registered domains. The `workers.dev` address would become a back door | |

## Not certain yet, checked while working

- **How to recognize "forwarded from my Gmail".** When Gmail forwards, the envelope sender changes and the `From` header stays. I have not seen the exact shape yet. That is why the `pengirim_amplop` column is stored, and the rejection rule will only be written after there are a few real emails in the table. Until then the safeguard is the random ingest address.
- **The webhook route and Cloudflare Access.** The webhook must be callable without login (it is guarded by the secret), while the pages must be guarded by Access. Per-route exceptions are checked in the Access documentation.
- **How to send a test email to `wrangler dev`.** Wrangler has a way to trigger the email handler locally. The exact command is checked in the documentation at the time.
- **CPU time of `postal-mime`.** Measured from the Cloudflare log after deploy. It cannot be measured from inside the code, because the clock on Workers does not move while code is running.

## Order of work

| # | Step | Who | What you learn |
|---|---|---|---|
| 1 | Move the documents into the project folder, `git init`, first commit | You | |
| 2 | Worker skeleton with one route that answers "alive", running in `wrangler dev` | Claude | Worker, Hono, wrangler |
| 3 | Table migration and `db.ts`, tried on local D1 | Claude | Migration, D1 |
| 4 | `ingest.ts` and the webhook door. Tried with `curl` from the laptop, including a double send and no secret | Claude, you run `curl` | Webhooks, secrets, idempotency |
| 5 | List and detail pages, with the three states | Claude | Server-side HTML, antislop |
| 6 | `email()` handler with `postal-mime`, tried locally | Claude | MIME, Email Worker |
| 7 | Read the whole diff, ask about what is unclear | You | |
| 8 | Create the D1 database, store the secret, deploy to your domain, turn off `workers.dev` | You, Claude guides | Deploy, secrets |
| 9 | Turn on Email Routing, create a random ingest address that points to the Worker | You | MX record, routing |
| 10 | Set up Cloudflare Access, test from incognito | You | Access |
| 11 | Add the forwarding address in Gmail. Its confirmation code shows up on the list page | You | This is the first end-to-end test |
| 12 | Create one Gmail filter for `alerts@seabank.co.id`, wait for the next transaction | You | Gmail filters |
| 13 | Look at CPU time in `wrangler tail` and `pengirim_amplop` from a real email, write the sender rejection rule | Claude | |
| 14 | Fill in the journal | You and Claude | |

Steps 2 to 6 all happen on the laptop, without touching the Cloudflare account. If you stop at step 7, there is nothing to clean up.

Steps 8 to 12 touch your account, DNS, and Gmail, so you do them. Step 9 changes the MX record: if that domain is already used for email, use a subdomain.

## Outside this phase

Parsers, the transaction table, categories, the Review screen, and Gmail filters for banks other than SeaBank. All of that is phase 2 and later.
