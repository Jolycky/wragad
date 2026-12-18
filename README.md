# Wragad

A personal expense tracker that fills itself from bank transaction emails. The bank sends an email for each transaction, this app reads it and records the expense, and you only review. It runs on your own computer, and the data does not leave it, unless you turn on the MCP door for AI clients yourself (see the MCP server section). Turning on the AI reader with a cloud provider (OpenAI, Gemini, or Claude) also sends the contents of bank emails outside your computer. The local Ollama option does not (see the AI reader section).

"Wragad" is a polite Javanese word for cost. The name is still a working name.

## Status

Early stage. Transactions can already be recorded by hand, bank emails can already be pulled from Gmail, and those emails can be read into transactions by an AI model you choose. The results wait on the Review screen until you check them. Rule-based parsers per bank do not exist yet.

- What works: storing raw emails, the webhook door, recording transactions through a form, the Transactions screen and the monthly overview, sender rules you can change on the Senders screen, categories and names on the Settings screen, an MCP server for AI clients, pulling email from Gmail over IMAP (read only) after connecting it with a Google sign-in button on the Settings page, a choosable AI reader (off by default), the Review screen, recording by hand from an email page, a Light and Dark switch, running with Docker.
- What does not exist yet: rule-based parsers per bank, which read emails without AI.
- What is planned: rule-based parsers, and recording from a photo of a receipt.

The full plan is in [docs/07-rencana-lokal.md](docs/07-rencana-lokal.md).

## Running

You need Docker.

```bash
docker compose up --build
```

Open `http://localhost:8787`. The first page is the Overview of the current month. The page can only be opened from this computer, because the app has no login.

Data is stored in a Docker volume named `wragad-data` and stays even if the container is removed. `docker compose down -v` deletes that volume along with its data.

### Settings

Secrets and how the app runs are set through a `.env` file. The file is optional.

```bash
cp .env.example .env
```

Fill in `WEBHOOK_SECRET` if you want to try the webhook door. Without that value the webhook rejects every request.

### Sending a test email

After `WEBHOOK_SECRET` is filled in and the app is running, you can send one test email with `curl`. The first command reads the secret from `.env` into a variable, so the value is not written to your terminal history. This example uses the Docker port, 8787. If you run the app with `npm run dev`, change it to 8788.

```bash
RAHASIA=$(grep '^WEBHOOK_SECRET=' .env | cut -d= -f2)
```

```bash
curl -X POST http://localhost:8787/webhooks/email -H "Authorization: Bearer $RAHASIA" -H "Content-Type: application/json" -d '{"messageId":"uji-1","from":"pengirim@contoh.test","subject":"[UJI] Email pertama","text":"Isi uji"}'
```

The response `{"status":"baru"}` means the email was stored and shows up on the Inbox page (`/inbox`, under More on a phone). Sending the same command again gets the response `{"status":"ganda"}`.

The app only responds when opened through `localhost` or `127.0.0.1`. If you open it with another name, add that name to `ALLOWED_HOSTS`.

### Two modes

| | Development | Production |
|---|---|---|
| Run with | `npm run dev` | `docker compose up` |
| Address | `http://localhost:8788` | `http://localhost:8787` |
| Database | `./data/wragad.db` | Docker volume `wragad-data` |
| Error page | Shows the original message | A general message, details only in the log |

The mode is set by `NODE_ENV`. If it is empty, the app treats itself as production. Docker is always production: `compose.yaml` sets `NODE_ENV`, `HOST`, `PORT`, and `DB_PATH` itself, so the `.env` values for those four only apply to `npm run dev`. Both can run at the same time because their ports and databases are different.

### Running tests

```bash
npm test
```

The list of cases and how to read them is in [docs/08-kasus-uji.md](docs/08-kasus-uji.md).

### Checking the code

```bash
npm run lint
```

Lint uses Biome with its default rules. Its settings are in `biome.json`.

### Monitoring (optional)

Prometheus, Loki, Alloy, and Grafana can run next to the app through a second compose file. First fill in `GRAFANA_ADMIN_PASSWORD` in `.env`; without it compose refuses to run. How to run it, the available metrics, and its security cost are in [docs/09-pemantauan.md](docs/09-pemantauan.md).

```bash
docker compose -f compose.yaml -f compose.pantau.yaml up -d --build
```

### Connecting Gmail

This section applies to the Docker and Node paths. Cloudflare has no Gmail sync, because email arrives through Email Routing.

Wragad reads your mailbox over IMAP in read-only mode. It does not delete, move, or mark emails as read. It only asks Gmail for emails from providers that are active on the Senders page. You sign in with Google once, with a button on the Settings page. There is no Gmail address or password in `.env`.

Google does not let an app ask people to sign in until the app is registered, so there is a one-time setup in your own Google account. The pages of the Google Cloud console change from time to time, so these steps say what to make, not which button to press.

1. In the Google Cloud console, create a project. The name does not matter, for example Wragad.
2. In that project, set up the consent screen. Pick "External" as the audience, and add your own Gmail address as a test user.
3. Create an OAuth client of the type "Desktop app". For that type Google accepts `http://127.0.0.1` with any port as the return address, which is what Wragad uses. Copy the client ID and the client secret that Google shows.
4. Start Wragad and open the Settings page (`http://localhost:8787/settings` with Docker, `http://localhost:8788/settings` with `npm run dev`). In the Gmail card, paste the client ID and the client secret, then press **Connect Gmail**.
5. Google asks you to sign in and to allow Wragad. Allow it. You come back to Settings, and the card shows your Gmail address.

After that, emails are pulled when the app starts, then again every `SYNC_INTERVAL_MINUTES` minutes (default 15, at most 1440). If the value is 0, there is no automatic pulling at all, including at start: emails are only pulled with the button. How far back emails are searched is set with `SYNC_SINCE_DAYS` (default 30). The Inbox page has a "Pull emails now" button and a notice about the last pull. **Disconnect Gmail** on the same card asks Google to cancel the sign-in and removes the address and token from the database. The client ID and secret stay, so connecting again is one click. If your `.env` still has `GMAIL_USER` or `GMAIL_APP_PASSWORD` from an older version, delete them: they are not read any more, and the log says so at startup.

Things you should know, because they are limits or costs:

- **The sign-in ends after 7 days while the Google project is in "Testing".** That is Google's rule for projects that are not published. The Gmail card then says so, and **Connect Gmail again** is one click. Publishing the project ("In production" on the consent screen) removes that limit.
- **Google warns that the app is not verified.** It is your own app and Google has not reviewed it, so the warning is expected. Read the screen, then continue if the app name is the one you made.
- **The consent screen says Wragad can read, compose, send, and permanently delete email.** That is Google's wording for the only permission its IMAP accepts, which covers the whole mailbox. Wragad only runs read commands: it opens the mailbox read-only and fetches emails without marking them read. The code is in `src/imap.ts`.
- **The sign-in is stored as text in the database, not encrypted.** Whoever can read `data/wragad.db` or the Docker volume `wragad-data` can read your mailbox until you press Disconnect, or remove Wragad at `https://myaccount.google.com/permissions`. The page only answers on this computer, but the file is the weak point. Do not copy the database file to places you do not trust.
- **After you sign in, the browser comes back at `127.0.0.1` instead of `localhost`.** Google asks for that address for a Desktop app. It is the same app. Your Light or Dark choice is kept per address, so you may need to pick it again.
- **The full sign-in with the real Google has not been tried yet.** The tests use a fake Google and a fake mail server. The only thing sent to the real Google was one try with a made-up client ID, which it refused, as it should. After your first pull, check in Gmail that your emails are still unread.
- Pulled emails are stored and given a status. They become transactions only if you turn on the AI reader (see "AI reader (optional)") or record them by hand from the email page.

The requirements and what proves each one are in [docs/21-spec-gmail-connect.md](docs/21-spec-gmail-connect.md).

### Training the transaction email recognizer (optional)

The rules on the Senders page sort emails by sender and subject. To sort them by content, there is a notebook that trains a small model from your own emails.

```bash
npm run ekspor-latih
```

That command reads the database at `./data/wragad.db` (or `DB_PATH`) and writes `privat/latih/email.csv`, one row per email. The `tebakan` column holds the app's guess based on the email status. It is a hint, not the answer: check each row, then write `transaksi` or `bukan` in the `label` column. Exporting again recalculates `tebakan` and does not touch `label`. After that, open `notebooks/pengenal-transaksi.ipynb`. Its Python libraries are listed in `notebooks/requirements.txt`.

If the app runs with Docker, the database is inside the volume, not in this folder. Copy it out first, with the app stopped for a moment so the copy is complete:

```bash
docker compose stop && mkdir -p data && docker compose cp wragad:/data/wragad.db data/wragad.db && docker compose start
```

The notebook explains each step: a baseline from the existing rules, TF-IDF and logistic regression, cross-validation, choosing a threshold, and reading the mistakes. It needs at least 20 emails per label.

- Training data and models live in `privat/`, which is not in git. It contains your bank emails, and the files are created readable only by your account on this computer.
- The notebook goes into git without output. Before committing, run `jupyter nbconvert --clear-output --inplace notebooks/pengenal-transaksi.ipynb`. The tests reject a notebook that still holds output.
- The app does not use this model yet. An email's initial status is still set by the rules on the Senders page, and changes to read when the email is recorded as a transaction.

### AI reader (optional)

The AI reader asks a language model to read emails with the status Waiting to be read into transactions. It is off by default. Turn it on by filling in `AI_BASE_URL` and `AI_MODEL` in `.env`, plus `AI_API_KEY` for a cloud provider (examples are in `.env.example`), then restart the app. The request format is OpenAI-style chat completions, which Ollama, Gemini, and Claude also accept, so switching providers only takes changing those three variables.

The safest option for bank emails is a model on your own computer through [Ollama](https://ollama.com): install Ollama, run `ollama pull gemma2:2b`, then set `AI_BASE_URL=http://localhost:11434/v1` and `AI_MODEL=gemma2:2b`. If Wragad runs in Docker, the address is `http://host.docker.internal:11434/v1`. `compose.yaml` already maps that name, so it also works on Docker Engine for Linux. On Linux, Ollama listens only on `127.0.0.1` by default, which the container cannot reach. Point it at the Docker bridge address, usually `OLLAMA_HOST=172.17.0.1`. Do not use `0.0.0.0`: that opens Ollama to the whole network. This Linux path has not been tried.

Emails are read when you press "Read waiting emails" on the Review screen, after each automatic pull from Gmail, or one at a time with "Read with AI" on the email page. One read handles at most 10 emails.

What you should know before turning it on:

- Cloud providers (OpenAI, Gemini, Claude) receive the content of your bank emails: sender, subject, and body. Headers and the Message-ID are not sent. Claude's documentation says this path is mainly for trying out and comparing, not yet for long-term use.
- The model can misread. In testing, a small model read a QRIS payment as income before the prompt was made clearer. That is why the results are not counted until you press Confirm on the Review screen.
- Email content is written by other people and can give the model orders. In testing, `gemma2:2b` obeyed a made-up email that told it to record income of Rp99.999.999. Two things hold this back: only emails from providers that are active on the Senders screen are read, and every result waits on Review.

The details are in [docs/15-spesifikasi-tinjau-ai.md](docs/15-spesifikasi-tinjau-ai.md). The AI reader only exists in the Docker and Node paths.

### MCP server (optional)

MCP is a way for AI clients such as Claude to call functions in another program. Through this door a client can read transactions, read incoming emails, and record transactions. The AI model belongs to that client. Wragad itself does not call any model.

The door does not exist until you fill in `MCP_TOKEN` in `.env` (create it with `openssl rand -hex 32`, at least 32 characters), then restart the app. The address is `http://localhost:8787/mcp`, and every request must carry an `Authorization: Bearer` header with that token.

There are five tools: `list_transactions`, `month_summary`, `list_emails`, `get_email`, and `add_transaction`.

Two things you should know before turning it on:

- Whatever the client reads through this door is also sent to the model provider that client uses. That includes the content of your bank emails if the client calls `get_email`.
- Email content is written by other people. An email can contain sentences that try to give the AI orders. Transactions recorded through MCP are counted right away, without going through the Review screen, so check them again on the Transactions screen. That screen does not show the source yet. In the database, the `sumber` column holds `mcp`.

The MCP door only exists in the Docker and Node paths, not on Cloudflare Workers.

### Without Docker

You need Node 26.

```bash
npm install
npm run dev
```

The database is created at `./data/wragad.db`.

### On Cloudflare Workers

The same code runs on Cloudflare Workers with D1 as the database. The owner maintains this path for personal use, and CI does not test it. To try it on your laptop:

```bash
cp .dev.vars.example .dev.vars
npm run migrate:cf-local
npm run dev:cf
```

To run it in a Cloudflare account, with a `workers.dev` address and a login in front, follow [docs/23-cloudflare-setup.md](docs/23-cloudflare-setup.md). It covers the pages and the database. Email does not arrive that way yet, because Email Routing needs a domain.

## Code layout

| File | Job |
|---|---|
| `src/app.ts` | Routes. Does not know whether it runs on Docker or Cloudflare |
| `src/ingest.ts` | Receives an already opened email and stores it |
| `src/sync.ts`, `src/imap.ts` | Pull emails from the mailbox. The first coordinates, the second speaks IMAP |
| `src/gmail.ts`, `src/routes-gmail.ts` | The Google sign-in for the pull: connecting, the new access token before each pull, disconnecting, and the three routes |
| `src/ai.ts` | AI reader: the prompt to the model, checking its answer, and recording the result |
| `src/routes-tinjau.ts`, `src/web-tinjau.tsx` | Routes and page for the Review screen |
| `src/web-kategori.tsx` | Category icons, colours, and the chip |
| `src/routes-akun.ts`, `src/web-akun.tsx` | Routes and pages for Accounts |
| `src/routes-anggaran.ts`, `src/web-anggaran.tsx`, `src/notifikasi.ts` | Budgets, Notifications, and how notifications are counted |
| `src/store.ts` | The storage interface and all SQL |
| `src/store-sqlite.ts`, `src/store-d1.ts` | Two storage implementations |
| `src/web.tsx` | Pages |
| `src/node.ts`, `src/worker.ts` | Entry points for Docker and for Cloudflare |
| `scripts/ekspor-latih.mjs` | Exports stored emails as training data in `privat/` |
| `notebooks/` | Python notebook for training the transaction email recognizer |
| `migrations/` | Schema changes, one file per step |

## Documents

| File | Contents |
|---|---|
| [docs/01-rancangan.md](docs/01-rancangan.md) | The problem, similar apps, MCP or webhook, initial architecture, phases |
| [docs/02-glosarium.md](docs/02-glosarium.md) | Technical terms with examples from this project |
| [docs/03-pedoman-desain.md](docs/03-pedoman-desain.md) | SOLID, Gestalt, HIG, and antislop as applied here |
| [docs/05-strategi-parser.md](docs/05-strategi-parser.md) | Extraction algorithm, supported providers, extraction layers |
| [docs/06-rencana-fase-1.md](docs/06-rencana-fase-1.md) | Plan for the Cloudflare version of the ingest path. Step 8 onward has been replaced |
| [docs/07-rencana-lokal.md](docs/07-rencana-lokal.md) | Current direction: the Docker version, features per phase, settings, the reason for each technology choice |
| [docs/08-kasus-uji.md](docs/08-kasus-uji.md) | List of white box and black box tests, latest results, and what is not tested yet |
| [docs/09-pemantauan.md](docs/09-pemantauan.md) | Prometheus, Loki, Alloy, Grafana: how to run them, example queries, and their security cost |
| [docs/10-spesifikasi-tampilan.md](docs/10-spesifikasi-tampilan.md) | Numbered requirements for the basic interface and how to check each one |
| [docs/11-desain-teknis.md](docs/11-desain-teknis.md) | Technical design document: structure, data, interfaces, security, decisions and their cost |
| [docs/12-spesifikasi-transaksi.md](docs/12-spesifikasi-transaksi.md) | Numbered requirements for transactions, the form, and its two screens |
| [docs/13-cerita-pengguna.md](docs/13-cerita-pengguna.md) | User stories, their status, and reference apps for the flow |
| [docs/14-spesifikasi-sinkron.md](docs/14-spesifikasi-sinkron.md) | Numbered requirements for pulling email from Gmail |
| [docs/21-spec-gmail-connect.md](docs/21-spec-gmail-connect.md) | Numbered requirements for connecting Gmail with a Google sign-in button, what the owner does once in Google Cloud, and what this does not make safer |
| [docs/15-spesifikasi-tinjau-ai.md](docs/15-spesifikasi-tinjau-ai.md) | Numbered requirements for the Review screen and the AI reader, and the results of trying it with Ollama |
| [docs/16-spec-layout.md](docs/16-spec-layout.md) | Numbered requirements for the side menu, the tab bar, and the Overview as the home page |
| [docs/17-spec-categories.md](docs/17-spec-categories.md) | Numbered requirements for category icons, colours, and the donut chart |
| [docs/18-spec-accounts.md](docs/18-spec-accounts.md) | Numbered requirements for Accounts, opening balances, and balances |
| [docs/19-spec-budgets-notifications.md](docs/19-spec-budgets-notifications.md) | Numbered requirements for monthly budgets and in-app notifications |
| [docs/20-spec-pengujian.md](docs/20-spec-pengujian.md) | How white box and black box testing was done: branch coverage, independent paths, mutation testing, black box cases from the specs, a browser pass, and what each found |
| [docs/22-spec-notification-panel.md](docs/22-spec-notification-panel.md) | Numbered requirements for the Notifications panel that the bell opens, and for the menu icons |
| [docs/23-cloudflare-setup.md](docs/23-cloudflare-setup.md) | Setting it up on a Cloudflare account: database, deploy, Access in front, the address last, how to check that strangers are refused, and what it does not cover |
| [DESIGN.md](DESIGN.md) | Visual direction: colours with their contrast ratios, type, shapes, layout. Still a draft |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Conventions for code, branches, commits, pull requests, fixture rules |
| [CLAUDE.md](CLAUDE.md) | Rules Claude reads in every session |

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first, especially the personal data section. Never paste a real bank email into an issue or pull request.

## License

AGPL-3.0, see [LICENSE](LICENSE). You are free to use and change it. If you share your changed version or run it as a service for other people, its code must be opened too.
