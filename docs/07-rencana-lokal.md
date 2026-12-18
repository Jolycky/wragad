# Plan: the local version, platform features, and the tech stack

Note, 18 December 2026, third: the Gmail app password was replaced by a Connect Gmail button on the Settings page, which signs in with Google ([document 21](21-spec-gmail-connect.md)). Step 6 below, and the app password wording in sections 3, 5 and 8, describe the plan before that change. The pull itself is still IMAP.

Note, 18 December 2026, second: the AI reader and the Review screen were built before the rule parsers, by the owner's decision. Details are in [document 15](15-spesifikasi-tinjau-ai.md).

Note, 18 December 2026: step 7 (the IMAP sync) has been written and tried with a fake server, and its requirements are in [document 14](14-spesifikasi-sinkron.md). Step 6 (app password) is still the owner's part. The owner also decided that Gmail is read through two paths: OAuth with read-only permission, and IMAP with an app password. This document was written when only IMAP was planned and has not been rewritten. The decision and its reasons are in [document 13](13-cerita-pengguna.md).

Status: approved 6 December 2026. Phase 1 steps 2 to 5 are done and tested. Step 7 (the IMAP sync) has been written, not yet tried with Gmail. Next is step 6 (connecting Gmail, the owner's part), then trying step 7 with that account.

This document replaces steps 8 to 13 in `06-rencana-fase-1.md` and the phase list in `01-rancangan.md` section 6.

## 1. Direction

Wragad runs on its user's computer through Docker, and is released as an open source project under the AGPL-3.0 license. Other people must be able to use it with one command, without a Cloudflare account and without buying a domain.

Cloudflare stays supported as a second way to run it, because the code already exists and the owner still uses it for personal needs.

| | Docker (main) | Cloudflare (second) |
|---|---|---|
| Incoming email | Pulled from Gmail over IMAP | Pushed through Email Routing |
| Database | One SQLite file | D1 |
| Page protection | Port only on `127.0.0.1` | Cloudflare Access |
| Tested by | CI and the owner | The owner only |
| Needs | Docker | A Cloudflare account and a domain |

## 2. Platform features

| Feature | Content | Phase |
|---|---|---|
| Email pipe | Pull or receive email, store raw, display | 1 |
| Rule engine | Parses bank emails with a fixed format. Free and testable | 2 |
| Manual entry | A form for cash and wallets without email | 2 |
| Review | Emails that failed to parse or guessed results, for a person to check | 3 |
| Source settings | Sender domains and subject keywords can be changed from the web page | 3 |
| AI extraction | Optional. Only for emails the rules failed to parse. Already built on 18 December 2026, and for now it runs before the rule parsers exist | 4 |
| MCP server | Claude or another MCP client can ask questions and log transactions | 5 |

One phase at a time. Each phase has its own plan, approved before work starts.

## 3. Settings: two places, two kinds

Settings are split by who changes them and how dangerous it is if they leak.

| | Environment (`.env`) | Source settings (database) |
|---|---|---|
| Content | Secrets and things about how the app is run | Rules for recognizing email |
| Examples | Webhook secret, port, database location, pull interval, AI provider address and key, MCP token | Provider name, sender domain, accepted and rejected subject keywords, active or not |
| Changed through | The file, then restart | The "Senders" page, takes effect right away |
| Shown on the web page | Never | Yes |
| Included in database backups | No | Yes |

Secrets are never stored in the database and can never be changed from the web page. If the web page ever leaks, all that is visible is the rules, not the keys.

One exception, since 18 December 2026: the Gmail client secret and refresh token are kept in the database, and the client secret is typed into the Settings page. The owner asked for a button instead of a file, and the refresh token only exists after the sign-in, so the app has to save it itself. Neither is ever shown again on a page ([document 21](21-spec-gmail-connect.md)).

### Defaults

The app comes with a list of default providers in `DEFAULT_PROVIDERS` in `src/providers.ts`. When the database is still empty, that list is copied into the table. After that the user is free to change it, and there is a button to go back to the defaults.

| Provider | Sender domain | Active by default | Notes |
|---|---|---|---|
| SeaBank | `seabank.co.id` | Yes | First parser |
| Jago | `jago.com` | Yes | English labels |
| BNI (wondr) | `bni.co.id` | Yes | |
| Mandiri (Livin) | `bankmandiri.co.id` | Yes | "Tidak Berhasil" is rejected through the subject |
| OVO | `ovo.co.id` | Yes | `ovo.id` holds promotions, not included |
| ShopeePay | `shopee.com` | No | The amount is only in the PDF attachment |
| GoPay | `go-pay.co.id` | No | Only monthly summaries and promotions |
| DANA | none | No | Sends no email. Logged by hand |
| BCA, BRI | not checked yet | No | The owner does not use them, their format has not been seen |

### Honest limits

Changing domains and keywords from the web page decides which emails are accepted. That is not enough to read the amount. Providers the user adds themselves are parsed by the general engine (label and value pairs), and if that fails, by AI when it is turned on. The result always goes to Review. An accurate parser for a new bank is still a code contribution with fixtures and tests.

## 4. AI and MCP

**AI.** Off by default. Turned on with three variables in `.env`: address, key, and model name. The proposed shape is an OpenAI-compatible API, because with that one shape the user can pick a local model through Ollama or a paid provider. If the variables are empty, the app runs fully without AI. API details are checked in the documentation when phase 4 is planned.

**MCP.** Wragad provides an MCP server at the same address as the web pages, guarded by a token from `.env`. Proposed tools: list transactions, monthly summary, the Review queue, and add a transaction. With that last tool, manual entry can be done through a conversation with Claude. It needs one dependency, chosen when phase 5 is planned.

## 5. Why this stack

| Choice | Reason | What was rejected and why |
|---|---|---|
| TypeScript | Data shape mistakes are caught before running. Important for money data | Plain JavaScript: a typo in a column name only shows up at run time |
| Node 26 | Already installed on the owner's laptop, and has a built-in SQLite module and test runner | Bun, Deno: new tools to learn with no benefit here |
| Hono | Runs on Node and on Cloudflare Workers without changes, so both ways of running use the same routes. Small | Express: does not run on Workers. Next.js: too big for four screens |
| HTML from the server (`hono/jsx`) | No build step for the views, no state in the browser, pages still work without JavaScript | React in the browser: adds a bundler and an API layer for a single-user app |
| SQLite | One file. Backup means copying that file. D1 is SQLite too, so the same SQL runs in both places | PostgreSQL: needs a second container and maintenance for one person's data |
| Hand-written SQL | There are few queries and they can be read as they are | ORM: an extra layer to learn and maintain |
| `postal-mime` | Already used and tested. Runs on Node and Workers | |
| `imapflow` (new) | IMAP client for pulling email. Checked again while working | Gmail API: it would give a narrower, read-only consent screen, but the pull would be rewritten and the Gmail API enabled in the owner's Google project. Not chosen for now (out of scope in document 21) |
| `@hono/node-server` (new) | The official Hono connector for Node | |
| Docker Compose | One command, same result on anyone's computer | Separate install scripts per operating system |
| `tsc` for compiling | Already installed | Bundler: nothing needs bundling yet |
| Node's built-in test runner | No dependencies. Parsers are pure functions, so their tests are simple | Vitest: only considered if the built-in one feels lacking |
| GitHub Actions | Free for public repos and built into pull requests | |
| AGPL-3.0 | The owner's decision. Anyone who runs a modified version as a service must open its code | MIT: allows closed versions |

## 6. Keeping SOLID without overdoing it

Interfaces are only created where there really is more than one implementation. There are three:

| Interface | Implementations | Why it is needed |
|---|---|---|
| Storage | SQLite, D1 | Two ways of running |
| Email source | IMAP pull, Cloudflare email handler, webhook | All of them end in the same `ingest` function |
| Parser | Rules, AI | AI can be turned off without changing anything else |

What we deliberately do not build: a plugin system, a dependency injection container, a message queue, multiple users, and a separate API for the views. Parsers stay pure functions that take an email and rules, then return a transaction or `null`.

## 7. Phase 1, local version: order of work

| # | Step | Who |
|---|---|---|
| 1 | Approve this document and the two new dependencies | You |
| 2 | Move the files into the project folder, `git init`, first commit | You, Claude helps |
| 3 | Storage interface with two implementations (SQLite and D1), and a migration runner for SQLite | Claude |
| 4 | Split the entry point: one file for Node, one for Workers. Both use the Hono routes | Claude |
| 5 | `Dockerfile`, `compose.yaml`, `.env.example`. Tried with `docker compose up` | Claude |
| 6 | Create a Google OAuth client and press Connect Gmail on the Settings page (planned as an app password in `.env` until 18 December 2026) | You |
| 7 | IMAP sync in read-only mode. Pull SeaBank emails, see them show up on the page | Claude, you run it |
| 8 | README: how to install, for someone who has just arrived | Claude |
| 9 | Fill in the journal | You and Claude |

### Done when

1. From a freshly cloned folder, `docker compose up` runs the app without installing anything other than Docker.
2. A SeaBank email that arrives in Gmail shows up on the list page without being touched.
3. Restarting the container does not lose data and does not duplicate emails.
4. The page cannot be opened from other devices on the same network.
5. Emails in Gmail stay unread after being pulled.
6. `npm run typecheck` still passes for both entry points.

## 8. Risks you need to know about

- **The Gmail connection opens the whole mailbox**, not just bank emails, because IMAP only accepts the full-mailbox scope. The refresh token is stored as text in the SQLite file. The safeguards: the database file does not go into git, the page only answers on this computer, the app only reads, and Disconnect (or removing Wragad at myaccount.google.com/permissions) revokes the token. Until then, whoever can read the database file can read the mailbox ([document 21](21-spec-gmail-connect.md)).
- **Two ways of running means two places that can break.** Cloudflare is not tested by CI. If maintaining it ever feels heavy, it is the first thing to be dropped.
- **Paid AI sends bank email content to a third party.** That is why it is off by default, and local models are supported.

## 9. Not certain yet, checked while working

- How `imapflow` searches by sender domain in Gmail, and how to remember the last email that was already pulled.
- Whether `postal-mime` behaves the same on Node as on Workers. Only answered once the IMAP sync is built.
- The Cloudflare path has never received a single email in production. On 18 December 2026 its deploy, its database tables, its Access gate, and a real sign-in with six pages behind it were tried on a real account, and the steps are in [23-cloudflare-setup.md](23-cloudflare-setup.md). Saving data through those pages has not been tried there yet. Email is still unproven there, because that account has no domain and Email Routing needs one. The steps for email are the old ones, in `06-rencana-fase-1.md` steps 9 to 13.

## 10. What was answered while working on steps 3 to 5

- `node:sqlite` on Node 26 runs without an experimental warning, so no dependency is needed for SQLite.
- Node types need one extra development tool, `@types/node`. It does not go into the image.
- `crypto.subtle.timingSafeEqual` only exists on Workers. The secret comparison is now written by hand over two hashes of the same length, so one piece of code runs in both places.
- `wrangler types` does not create types for secrets if `.dev.vars` does not exist, and in CI that file indeed does not exist. That is why `worker.ts` writes the shape of its bindings itself.
- The image size is 389 MB. Most of it is the `node:26-slim` base image. Not made smaller yet.
