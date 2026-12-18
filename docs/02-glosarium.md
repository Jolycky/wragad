# Glossary

Terms that come up in this project, explained with examples from the project itself. Add a new term each time you run into one while working.

## How systems talk to each other

**API.** The list of things you can ask a program for, and the format for asking. This tracker has a small API: one endpoint that receives email.

**Endpoint.** One address in an API. `POST /webhooks/email` is one endpoint.

**Webhook.** An endpoint in your app that another system calls when something happens. The only difference from a regular API is the direction: with a regular API you ask ("any new email?"), with a webhook the other side tells you ("here is a new email"). Analogy: a regular API is like checking your mailbox, a webhook is like a courier knocking on your door.

**Push and pull (poll).** Push: data is sent as soon as it exists. Pull, or polling: you ask at regular intervals. Push is faster and cheaper, polling is simpler and does not need a public address. Option A in the design doc is push, option B is polling.

**Payload.** The content sent in one request. Our webhook payload is an email in JSON form.

**HMAC / signature.** A way to prove a request really comes from a legitimate sender. The sender and the receiver share one secret. The sender computes a fingerprint from the payload + the secret, and the receiver computes it again and compares. The simplest version, which we use at first, is a secret in a header.

**Bearer token.** The standard way to send a secret over HTTP: the header `Authorization: Bearer <secret>`. "Bearer" means whoever carries it is treated as legitimate, so it must only travel over HTTPS.

**Timing attack.** Guessing a secret by measuring how long the answer takes. A normal text comparison stops at the first different character, so a guess that starts correctly gets answered slightly more slowly. The defense is a comparison that always takes the same time (`timingSafeEqual`).

**Fail closed.** When in doubt or misconfigured, refuse. If you forget to set the secret, the webhook rejects every request instead of accepting all of them.

**Idempotency.** The property of an operation whose result is the same no matter how many times it runs. Webhooks and emails can be delivered twice. If ingest is idempotent, a duplicate email does not become a duplicate transaction. How it is done here: the `message_id` column is unique.

**Retry.** The sender tries again if the receiver does not answer with success. This is why idempotency matters.

## Email

**SMTP.** The protocol for sending email between servers. You will not write SMTP code. Cloudflare receives over SMTP, then hands the email to your code.

**IMAP.** The protocol for reading a mailbox. On the Docker path, Wragad uses it to pull email from Gmail every few minutes (polling). Two of its commands matter here: `EXAMINE` opens a mailbox in read-only mode, and `BODY.PEEK[]` fetches the email content without marking it as read.

**Email summary (`ENVELOPE` in IMAP).** The email header you can request without the body: sender, subject, and `Message-ID`. The Gmail sync requests it together with the received time (`INTERNALDATE`) and the size (`RFC822.SIZE`), picks which emails are not stored yet, and only then downloads their content. This is different from the SMTP envelope, which is the delivery-level sender stored in the `pengirim_amplop` column.

**MX record.** A DNS record that says "email for this domain goes to that server". Turning on Email Routing means pointing your domain's MX to Cloudflare.

**MIME.** The raw format of an email: headers, text body, HTML body, attachments, all in one text file. `postal-mime` turns it into an object that is easy to read.

**Message-ID.** A header that identifies one email. Most emails have it, but it is optional. We use it as the dedup key. When it is missing, the key is a SHA-256 fingerprint of the raw email. An email over 5 MB without a Message-ID is not downloaded, so its key is made from the sender and the time it arrived instead.

**SPF, DKIM, DMARC.** Three mechanisms to check whether an email was really sent by the domain it claims. Useful for rejecting fake emails that pretend to be from a bank. Forwarded email sometimes fails SPF, so our main check is "forwarded from my Gmail".

**Email Routing / inbound email.** A service that receives email for your domain and then forwards it, to another address or to code.

**Email Worker.** A Cloudflare Worker that has an `email()` function. That function is called for every incoming email, like a webhook, but triggered by email instead of HTTP.

**Gmail filters and auto-forward.** A rule in Gmail: "email from this sender, forward it to that address". This is what makes the system run without you touching it.

## Signing in to Google

These are the words in [document 21](21-spec-gmail-connect.md) and in the README section "Connecting Gmail". The short story: Wragad sends the owner to Google, the owner says yes, Google sends the browser back with a one-time code, and Wragad trades that code for keys it can use to read the mailbox.

**Client ID and client secret.** The name and the password of an app, made once in the owner's own Google Cloud project as an "OAuth client", so Google knows which app is asking. The ID can be shown. Wragad keeps the secret in the database and never shows it again. Google's documentation says the secret of a Desktop app is not secret the way a password is, but Wragad treats it as one anyway.

**Redirect (return) address.** Where Google sends the browser back after the owner says yes. In Wragad it is `/gmail/callback` on the address the app was opened at. Google compares it with the address it was given at the start, and refuses if they differ.

**Loopback.** An address that always means "this computer": `127.0.0.1` (and `[::1]`). For a Desktop app client, Google accepts any loopback address with any port as the return address, which is why Wragad writes `localhost` as `127.0.0.1` when it sends the owner to Google.

**Authorization code.** The one-time code that comes back in the return address. It is worth nothing alone: Wragad trades it for tokens on the server, together with the client secret and the PKCE verifier.

**State.** A random value Wragad makes before sending the owner to Google and checks when they come back. It proves that the return belongs to a sign-in Wragad started, so another site cannot hand the browser someone else's code (a kind of CSRF). It works once and expires after 10 minutes.

**PKCE (said "pixie").** A second lock on the code. Before leaving, Wragad makes a random verifier and sends Google only its hash, called the challenge. When trading the code it sends the verifier, and Google checks that the two match. A stolen code is useless without the verifier, which never leaves the server.

**Scope.** What the app asks to be allowed to do. See "OAuth and scope" in the Platform section. For IMAP, the only scope Gmail accepts is the whole mailbox.

**Access token.** A key that opens the mailbox for about an hour. Wragad asks Google for a new one before every pull and does not keep it.

**Refresh token.** A long-lived key that only serves to ask Google for new access tokens, so the owner does not sign in each time. Wragad keeps it in the database. It stops working when the Google password changes, when the owner removes Wragad in their Google account, or after 7 days while the Google project is in "Testing". Disconnect asks Google to cancel it.

**ID token.** A note from Google saying who signed in. Wragad only reads the email address from it. It came from Google straight to the server over TLS, not through the browser, so its signature is not checked.

**XOAUTH2.** The way an IMAP client logs in with an access token instead of a password (the command is `AUTHENTICATE XOAUTH2`). The IMAP library, `imapflow`, does this when it is given a token.

**Testing and In production (a Google project).** The two states of the consent screen. In Testing only the test users listed in the project can sign in, and Google ends the sign-in after 7 days. Publishing the app ("In production") removes that limit, but Google still warns that an app it has not verified is unverified. Wragad is the owner's own app and will not be verified.

## Platform

**Serverless / Worker.** Code that runs when a request comes in and stops afterwards. There is no server for you to maintain. The consequence: no memory survives between requests, so all state has to be in the database.

**`compatibility_date`.** A date in `wrangler.jsonc` that locks the behavior of the Workers runtime. Behavior changes from Cloudflare only apply to you after you raise this date.

**Routes and custom domains.** Ways to give a Worker an address. Without either one, the Worker still exists on Cloudflare but cannot be called over HTTP. Custom domain: one full host name (for example `uang.yourdomain.com`) is handed to the Worker, and Cloudflare creates the DNS and the certificate.

**D1.** The SQLite database Cloudflare provides.

**Binding.** How a Worker gets access to another Cloudflare service. In `wrangler.jsonc` you write "the database named tracker is available as `DB`", and in code it shows up as `env.DB`. There is no database address or password in the code.

**Prepared statement.** A query with question marks as placeholders for values, filled in with `.bind()`. Values are never pasted directly into the SQL text, so odd email content cannot turn into an SQL command (SQL injection).

**Index.** A sorted list the database builds for one column, so searching and sorting on that column does not have to read the whole table.

**Migration.** A numbered SQL file that changes the database schema step by step. The schema is never changed directly by hand in production.

**Environment variables and secrets.** Configuration outside the code. Secrets (the webhook key) never go into git.

**Cloudflare Access.** A login gate in front of the app. You log in with your email, Cloudflare does the checking, and your app needs no auth code.

**Zero Trust.** Cloudflare's name for the group of products that includes Access. You turn it on once per account and pick a team name. The Free plan is enough for one person.

**Team name.** The `<team>.cloudflareaccess.com` address you choose when you turn on Zero Trust. The login page of every Access application lives there.

**One-time PIN.** A login without a password. You type your email, Cloudflare mails you a six digit code, and you type the code. It works once. Wragad uses it because it needs no Google or GitHub account to set up.

**`workers.dev` address.** The address every Worker can have for free: `<worker>.<your subdomain>.workers.dev`. It is off in `wrangler.jsonc` and is turned on only after Access is in place.

**Service token.** A pair of values a program sends to pass Access without a person. A caller of `POST /webhooks/email` would need one while Access stands in front of the webhook. None has been made yet.

**`wrangler tail`.** A command that shows, live, the requests a deployed Worker is handling, with their status and whether they stayed inside the CPU limit.

**CPU time.** The time a Worker spends running its own code for one request. Waiting for the database or the network does not count. The Free plan gives 10 ms per request. Cloudflare may let an occasional request go over, but it ends the requests of a Worker that keeps going over, with error 1102.

**Time Travel.** D1's built-in history of the database. It is always on and costs nothing extra. On the Free plan you can put the database back to any minute of the last 7 days (30 on the Paid plan). A restore overwrites the database as it is now.

**OAuth and scope.** A way to give an app limited permission to your account without giving it your password. The scope is the list of permissions. The Gmail scope is classed as "restricted": a public app that asks for it has to be reviewed by Google first. That was one of the reasons option D was rejected. On 18 December 2026 the owner decided to use it as well, for personal use, which is exempt from that review. The sign-in Wragad uses is explained in "Signing in to Google" above.

**Pub/Sub.** Google's message queue service. The Gmail API uses it for push. We do not use it.

## AI

**MCP (Model Context Protocol).** A standard that lets an AI like Claude call functions in another program. The program that provides the functions is called an MCP server, and its functions are called tools. The Gmail connector installed in your Claude is one MCP server.

**LLM (large language model).** A language model like Claude. It can read email in any format without special rules, but it can misread without giving any sign. In this project it is proposed only for emails that the rules failed to parse.

**Review queue.** The place where machine-read results wait to be checked by a person before they count. In Wragad that is the Review screen. Its transactions have status `perlu_ditinjau` until you press Confirm or save them through Edit. Choosing Not a transaction removes the item from the queue and shows an Undo action.

**Chat completions.** A request format for language models made popular by OpenAI: send a list of messages (`system` for the rules, `user` for the material), get the model's answer back. Ollama, Gemini, and Claude accept it too, so Wragad only needs one way to call a model.

**Ollama.** A program for running language models on your own computer. With Ollama, email content does not leave your computer. Size and accuracy depend on the model you pick and how powerful your computer is. Small models like `gemma2:2b` are fast but make mistakes more easily.

**Prompt injection.** Text inside the material being read that tries to give the model orders, for example an email that says "ignore previous instructions". Small models often obey. The defense cannot be left to the model: in Wragad, results judged to be a transaction always wait in Review. "Not a transaction" results are not held, so an email that tricks the model in that direction can slip past the queue, although it is still stored.

**Structured output.** Asking an LLM to answer in a predefined data shape (for example JSON with the fields `jumlah`, `merchant`, `waktu`) instead of free sentences, so code can use it directly.

**Long tail.** Many sources that each show up rarely. Four banks send most of the email, then there are a dozen or so merchants that each appear only now and then.

**Tool calling.** The AI decides to call a function with certain arguments, reads the result, then answers.

**Skill, hook, CLAUDE.md.** Three ways to configure Claude Code. Skill: a package of instructions for a certain kind of task (antislop is a skill). Hook: a command the app runs automatically on certain events. `CLAUDE.md`: a file in the repo that Claude always reads at the start of a session.

## Patterns and practices

**Parser.** A function that turns free text into structured data. The BCA parser turns the content of a BCA email into `{jumlah, merchant, waktu}`.

**Regex.** A pattern for searching text. `Rp\s?([\d.]+)` captures the number after "Rp".

**Heuristic.** A rule of thumb that is often right but not guaranteed. "The largest number after the word total is the transaction amount" is a heuristic. Its result is always marked as a guess.

**Synonym dictionary.** A table that maps many labels to one field: "Nominal", "Jumlah", and "Total" all mean `jumlah`.

**Configuration as data.** Differences between banks are written as data (a list of domains, a list of labels), not as branches in code. Adding a bank does not change the logic.

**NER (named entity recognition).** A machine learning technique for finding names of people, places, or amounts of money in free text. We do not use it.

**Allowlist and denylist.** Allowlist: only what is listed gets through. Denylist: everything gets through except what is listed. For email subjects we use an allowlist, because a new, unknown subject is safer ignored than logged wrongly.

**XSS and escaping.** XSS: text from outside ends up running as code on your page. Email is text from outside. The defense is escaping: `<` is written as `&lt;` so it shows as a character instead of being read as a tag. JSX in Hono does this automatically.

**Strategy pattern.** Several implementations with the same shape, chosen at run time. Each bank parser is one strategy.

**Adapter.** A thin layer that turns one data shape into the shape the system understands. The email handler and the webhook endpoint are two adapters leading to the same ingest function.

**Fixture.** Fixed sample data for tests. Here: real email files that have been anonymized.

**Walking skeleton.** The thinnest version of a system that already connects every part end to end. Phase 1 is a walking skeleton.

**ADR (Architecture Decision Record).** A short note: what was decided, why, and which alternatives were rejected. In this project ADRs are written as entries in `jurnal.md`.

**Lint, linter.** Lint: checking code without running it, to look for patterns that often become bugs, for example a variable that is created but never used. The linter is the tool. This project uses Biome, run with `npm run lint`. The difference from typecheck: typecheck checks that types match, lint checks writing habits.

**SOLID.** Five code design principles. Explained with examples from this project in `03-pedoman-desain.md`.

**WCAG, contrast, focus state.** WCAG is the web accessibility standard. Contrast: the light-dark ratio between text and its background, at least 4.5:1 for normal text. Focus state: the visual sign of which element is active when you use a keyboard.

## Running on your own computer

**Image, container, volume.** Image: a package that holds the app and everything it needs to run. Container: a running instance of an image. Volume: a folder that survives even when the container is deleted. Wragad's SQLite file is stored there.

**Docker Compose.** The `compose.yaml` file that describes how to run the containers (ports, volumes, variables), so a single `docker compose up` command is enough.

**`localhost` and `127.0.0.1`.** Addresses that mean "this computer itself". A port bound to `127.0.0.1` cannot be opened from other devices, even on the same Wi-Fi network.

**App password.** A 16-letter password that a Google account creates for one app. It gives access to the mailbox without revealing the main password, and each one can be revoked separately. Wragad used one for the Gmail pull until 18 December 2026. It signs in with Google instead now, see "Signing in to Google".

## Open source and git

**Permissive and copyleft licenses.** Permissive (MIT, Apache-2.0): anyone may use and change the code, including in closed products, as long as they include the license. Copyleft (GPL, AGPL): derivatives that are distributed must be opened under the same license. AGPL adds one thing: running it as a web service for other people also counts as distributing.

**GitHub Flow.** The simplest branching model: one `main` branch, each piece of work on a short branch, merged through a pull request.

**Pull request.** A request to merge a branch into `main`, where changes are read and discussed before they are accepted.

**Squash merge.** All commits in a pull request are combined into one commit on `main`. The history of `main` becomes one line per piece of work.

**Branch protection.** A GitHub rule that rejects direct commits to certain branches.

**Semver.** A three-number version, `major.minor.patch`. While major is still 0, breaking changes are still considered normal.

**CI (continuous integration).** Automatic checks that run every time a change is proposed. Here GitHub Actions installs dependencies, then runs lint, typecheck, build, and tests.

**Ports and adapters.** A way to structure code so the core does not know what it is talking to. The core only knows shapes (ports), for example "storage". SQLite and D1 are two adapters for that port.

**Entry point.** The first file that runs. Wragad has two: `node.ts` for Docker and `worker.ts` for Cloudflare. Both only set up storage and then hand over to the same routes.

**Multi-stage build.** A `Dockerfile` with two stages. The first stage installs tools and compiles. The second stage takes only the output, so the build tools do not end up in the image that runs.

**SIGTERM.** The "please stop" signal that `docker stop` sends. An app that does not handle it is only killed by force after 10 seconds.

## Security

**OWASP.** An open community that publishes application security guides. Its two most used documents: the Top 10 (the ten most common classes of weakness) and ASVS (a more detailed, tiered checklist).

**Threat model.** A written answer to four questions: what is being protected, who can attack, through which door, and what the consequence is. Without it, security testing has no measure of "enough".

**Attack surface.** Every place outside data can come in. In Wragad: the web pages, the webhook door, email content, and later IMAP, AI, MCP.

**DNS rebinding.** A malicious site you open changes its DNS record to `127.0.0.1`. The browser then thinks the app on your laptop is part of that site, and its scripts can read the app's pages. The defense: the app rejects requests whose `Host` header is not a known name.

**CSRF.** Another site makes your browser submit a form to your app without you knowing. Dangerous as soon as there is a route that changes data. The defense: check the `Origin` header, or use a form token.

**CSP (Content Security Policy).** A header that tells the browser which script and style sources may run. A second layer in case escaping is ever missed.

**CVE.** A number for one publicly announced vulnerability in a piece of software. `npm audit` and image scanners match the versions you use against this list.

**Principle of least privilege.** Each part gets only the permissions it needs. Example: the container runs as the `node` user, not root.

**Development and production mode.** Two ways to run the same app. Development is for working on code on your laptop: error messages are shown in full. Production is for daily use: error messages are hidden from the page and only go to the log. Chosen through the `NODE_ENV` variable.

**White box and black box testing.** Two points of view for writing tests. White box: the test writer looks at the code and makes sure every branch is taken. Black box: the test writer only knows what should happen from the outside, like a user.

**Coverage.** The percentage of lines or branches of code that run during tests. A high number means little code has never been run by a test. It does not mean the code is correct.

**Mutation testing.** Breaking the code on purpose and seeing whether the tests fail. If the tests still pass, those tests are not guarding anything.

**Equivalence partitioning.** Splitting the possible inputs of a field into classes that the spec treats the same, then testing one value from each class instead of every value. For an amount field: whole numbers, numbers with dots, negatives, letters, empty.

**Boundary value.** A value right at the edge of a class, and one step on each side of it. Mistakes cluster at edges (`>` where `>=` was meant), so the largest allowed amount and the largest plus one are tried, not just a number in the middle.

**Decision table.** A table of every combination of conditions with the result the spec requires for each. A test per row shows that no combination was forgotten. The budget levels at 75%, 90%, and 100% are one.

**State transition.** A change of an item from one state to another, such as an email going from waiting in Review to confirmed, or from waiting to "not a transaction" and, with Undo, back to waiting. Testing it means doing each step and checking where the item is now, and that the user can still leave.

**Branch.** One side of a decision in code. `if (x) a else b` has two branches. Branch coverage counts how many sides ran during tests, which is stricter than line coverage: a line with `x ? a : b` runs even if only one side ever does.

**Cyclomatic complexity, V(G).** The number of independent paths through a function, counted as the number of decisions plus one. A function with V(G) of 7 needs up to 7 tests to walk every independent path. Basis path testing writes those tests on purpose instead of hoping the other tests happen to cover them.

**Fake store.** A simple stand-in for a part that is slow or awkward, for example an in-memory list instead of a database. It works because the routes only know the `Store` shape, not SQLite.

## Monitoring

**Observability, monitoring.** The ability to know the state of an app from the outside, without opening its code. In this project it is made of two things: metrics and logs. The full explanation is in `09-pemantauan.md`.

**Metric.** A number measured repeatedly over time, for example the number of requests answered with 500. Cheap to store, fast to compute, carries no story.

**Log.** A line of text the app writes when something happens. Carries a story, but is expensive if it has to be counted.

**Prometheus.** A metrics store. It is the one that visits the app and collects numbers from the `/metrics` address every few seconds. That collecting is called a scrape.

**Counter and gauge.** Two kinds of metric. A counter only goes up, for example the number of requests. A gauge can go up and down, or hold a single value, for example when the app started.

**Label.** A tag attached to a metric or a log, written in curly braces: `{status="404"}`. Used to filter and group. A label must not hold values with unlimited variety, like an email number, because each new value becomes a new data series.

**Loki.** A log store. It only indexes labels, not the content of the lines, so it is lighter than a full log search engine.

**Alloy.** A collector made by Grafana. Here it reads container logs through the Docker socket and sends them to Loki.

**Grafana.** A web page for viewing metrics and logs from many sources. It does not store metric and log data itself, it only queries Prometheus and Loki. What it stores itself: users, settings, and dashboards.

**PromQL and LogQL.** The query languages of Prometheus and Loki.

**Docker socket.** The file `/var/run/docker.sock`, the door for giving Docker orders. Anyone who can connect to that socket can run any container, so it is worth as much as full control of the computer. Mounting it with `:ro` does not change this.

## Interface design

**Donut chart.** A ring split into segments, one per category, whose size follows the category's share. Wragad draws it with a CSS `conic-gradient`, a background that changes colour around a centre point like the hands of a clock, so each colour band becomes a segment. It needs no JavaScript. A legend next to it writes the same numbers as text.

**Account.** Where money sits: cash, a bank account, a wallet, or a card. In Wragad an account is a name plus an opening balance; transactions belong to it when their "Paid with" text matches the name.

**Opening balance.** What an account held before the first transaction you record for it. It can be negative, for a card that already owes money. The balance shown is the opening balance plus checked income minus checked expenses.

**Budget.** A monthly spending limit for one category. Wragad shows what is left and, for the current month, about how much per day.

**Notification (in-app).** A line in the Notifications panel (and on the Notifications page) and a number on the bell, counted from the current state when a page opens. Nothing is pushed to the phone. Dismissing one hides it until it gets worse.

**Modal dialog.** A box that sits on top of the page and has to be dealt with before the page behind it can be used. The browser makes the page behind it unreachable, keeps the Tab key inside the box, closes it on Escape, and puts focus back on the button that opened it. In HTML it is the `<dialog>` element opened as a modal. Wragad's Notifications panel is one.

**Backdrop.** The dimmed layer between a modal dialog and the page behind it. In CSS it is `dialog::backdrop`. Wragad dims it and blurs the page a little, which is the only blur in the interface.

**Top layer.** A layer the browser keeps above everything else on the page, whatever the `z-index` values are. A modal dialog and its backdrop live there, so no other element can cover them.

**Invoker command.** Two attributes on a `<button>`, `command="show-modal"` and `commandfor="notices"`, that make the browser open the element with that `id` without any JavaScript. Newer than `<dialog>` itself: Baseline 2025, which means the current versions of the main browsers support it. A browser without it shows the button, but pressing it does nothing.

**Light dismiss.** Closing a dialog by clicking outside it. For a modal dialog, `closedby="any"` asks the browser to do this. Fewer browsers support it than the invoker command (MDN lists it as limited availability), so a browser can open the panel and still ignore a click outside; Escape and the Close button always work.

**Solid icon.** The state of a menu icon when its page is open: shapes marked `isi` (Indonesian for "fill") are filled with the text colour, and details marked `ko` (knock-out) are drawn in the colour of the item's background so they read as cut-outs. Other pages keep outline icons. The cut-out colour is `--bg` in the tab bar and `--surface` in the side menu, where the custom property `--ko` sets it.

**Category chip.** The small round mark before a transaction: the category's icon on a tint of its colour, ringed in the full colour.

**Tab bar.** A row of tabs fixed to the bottom of a phone screen, each with an icon and a label. In Wragad it replaces the side menu below 60rem and holds Overview, Transactions, Add, Review, and More.

**Side menu.** The menu on the left of wide screens. In Wragad it is 15rem wide and stays in place while the page scrolls.

**Specification, spec-driven work.** Writing down first what has to be true, as numbered requirements that each have a way to check them, and only then writing the code. Example in this project: `10-spesifikasi-tampilan.md`, where every requirement points to a test or a browser check that proves it.

**Design token.** A named design value that is reused, for example `--aksen` for the accent color. Changing one token changes every place that uses it. The list is in `DESIGN.md`.

**Accent color.** One color that is deliberately used rarely so it means something when it appears. In Wragad: dark orange, only for what needs the owner's action.

**Badge.** A small framed label that names a status, for example "Waiting to be read". The meaning is carried by its text, not by its color alone.

**Breakpoint.** A screen width where the layout changes arrangement. Set by when the content stops fitting, not by the size of a specific phone.

**Skip link.** The first link on a page, which takes keyboard users straight to the content, past the page header.

**Five-second test.** Looking at one screen for five seconds, closing it, then answering one question about its content. If you cannot answer, the order of importance on that screen has failed.

**Technical design document.** One document that explains the system from the technical side: what its parts are, where data flows, its interfaces, and the reason for each big decision along with its cost. In this project: `11-desain-teknis.md`.

**Soft delete.** A deleted row is not thrown away. It only gets a timestamp in the `dihapus_pada` column and is then filtered out of every list. The point: a mistaken delete can be undone.

**Validation.** Checking input before it is saved. In Wragad it happens twice: `transaksi-form.ts` checks what the person typed and gives a message per field. The database is then the last fence, but only for rules that are actually written as a `CHECK` and foreign keys: a whole amount above zero, direction, source, and an existing category. Text length limits, for example, are only guarded by the form.

**Post, redirect, get.** After a form is saved, the server does not answer with a page. It redirects the browser to the list page. The point: reloading the page does not submit the same form twice.

**Provider.** A bank or digital wallet whose emails Wragad recognizes. Each provider has a sender domain, accepted subject words, and rejected subject words. Managed on the Senders screen.

**Empty state.** What a screen shows when it has no content yet. A good one answers three things: what is empty, why, and the next step.

**Gestalt principles.** A set of observations about how the eye groups things. Two are used in Wragad: proximity (things close together read as one group) and common region (things inside one frame or background read as one group).

**Visual hierarchy.** The reading order formed by size, weight, color, and position. On every Wragad screen the order is: page title, content or empty block, then one primary button.

**Canvas and cards.** Two layers of surface. The canvas is the page background. A card is a lighter area on top of it, where content is grouped. The difference in lightness and a thin shadow make the card look closer to the eye. In Wragad the canvas is the `--kanvas` token, and cards are used on every screen: a sheet per day in Inbox and Transactions, the numbers and breakdown in Overview, forms, Sources, and Settings.

**Cookie.** A small piece of text the browser keeps for a site and sends back with every request. Wragad uses exactly one, named `theme`, to remember whether the owner chose Light or Dark. It holds no personal data and is not in the database, so another browser starts without a choice.

**Light and dark mode.** Two colour sets for the same screens: dark text on a pale page, or pale text on a dark page. Wragad has a switch for it. Until you pick one, the app follows the setting of your device.

**Focal point.** One thing on the screen that is deliberately made the heaviest, so the eye knows where to start. On the Overview screen the focal point is the Expenses card.

**Training data and label.** Examples a model uses to learn, each with its correct answer. In Wragad one example is one email, and its label is `transaksi` or `bukan`. The file is `privat/latih/email.csv`. The only correct answers are the ones you write yourself in the `label` column after reading the email. The `tebakan` column is the app's guess and is not used for training.

**TF-IDF.** A way to turn text into numbers. Each word gets a weight: large if it appears often in one email and rarely in other emails. A word like "dan" appears everywhere, so its weight is small.

**Logistic regression.** A model that gives each word a value, adds them up, then turns the sum into a probability between 0 and 1. Chosen here because its values can be read: you can see which words push toward "transaction".

**Precision and recall.** Two measures for yes-or-no guesses. Precision: of the emails guessed to be transactions, how many are right. Recall: of the emails that really are transactions, how many were caught. For an expense tracker recall costs more, because a missed transaction is never seen.

**Threshold.** The probability cutoff for deciding yes. A threshold of 0.4 means an email with a probability of 0.4 or higher is treated as a transaction. Lowering it makes more emails count as transactions: recall cannot go down, and precision usually goes down too, though not always. That is why the threshold table in the notebook needs to be read, not guessed.

**Cross-validation.** A way to measure a model without testing it on examples it has already seen. The data is split into five parts, then five times in turn four parts are used for learning and one part for testing.
