# Test cases

A list of all automated tests and how to run them. Each case has the same number as its test name in the code.

## Two kinds of tests

**White box**: tests written by looking at the code. The goal is that every `if` branch runs at least once. Functions are called directly, and storage is replaced with an in-memory fake when that makes the test simpler.

**Black box**: tests written from the user's point of view, without looking at the code. The app runs for real on a random port with a temporary database, and is only reached over HTTP.

The two cover each other. White box finds branches nobody tested. Black box finds parts that are correct on their own but wrong when put together.

## Running

```bash
npm test
```

That command compiles first, then runs every `test/*.test.js` file with Node's built-in test runner. There are no extra dependencies. To see coverage:

```bash
npm run build && node --test --experimental-test-coverage "test/*.test.js"
```

A few `Error: no such table` lines will show up in the middle of the output. That is on purpose: WB-60 to WB-62 use a store that always fails, and the app writes that error to the log.

## Latest results

18 December 2026: 244 tests (194 white box, 50 black box), 244 passed. Coverage: 99.53% of lines and 99.06% of functions, and between 97.90% and 97.96% of branches, for the files the tests load. The branch figure is not the same on every run of the same code: three runs of the final code gave those two figures. The white box tests alone, which run in one process, give 99.67% of lines, 97.83% of branches, and 98.56% of functions. The method and the branches left on purpose are in `20-spec-pengujian.md`.

To make sure the tests really guard the code, the code was broken on purpose, one change at a time. The first ten breakages (6 December) were all caught:

| Breakage introduced | Tests that failed |
|---|---|
| Host name check turned off | WB-50, BB-12, BB-16 |
| Short column limit raised to 2000 | WB-10 |
| Migration `ROLLBACK` replaced with `COMMIT` | WB-27 |
| Error details always shown | WB-60 |
| List order reversed | WB-24 |
| Secret comparison always says it matches | WB-41, BB-04, BB-05, BB-15 |
| Bodies over 1 MB still saved | WB-12 |
| `ON CONFLICT` removed from the SQL | WB-22, BB-06 |
| Requests to `/metrics` counted too | WB-72, BB-19 |
| Emails not counted | WB-73, BB-20 |

On 18 December the same was done for Accounts, Budgets, and Notifications: twelve more breakages, all caught after the tests in WB-260 to WB-268 were added. The table is in `20-spec-pengujian.md`, section 1.3. The black box tests BB-30 to BB-47 were broken the same way: fourteen breakages, all caught (section 2.6). The notification panel and the menu icons (WB-281 to WB-285, BB-50) were broken ten ways, all caught, and a real fault found in review is guarded by WB-285 and BB-50 (section 3).

## Not tested yet

- **Cloudflare path**: `src/worker.ts` and `src/store-d1.ts`. Both need the Workers runtime. The email handler, including the branch for emails over 5 MB and emails without a Message-ID, has no automated tests yet.
- **Automatic pull after startup in `src/node.ts`**: it runs when the interval is above zero, and it only does something once Gmail is connected. BB-45 runs it with the default interval and nothing connected, so it returns without a pull. No test lets the app itself start a pull at startup with Gmail connected, because it would sign in to the real `imap.gmail.com` with a made-up address: BB-49 sets the interval to 0 for that reason. WB-277 does run pulls with Gmail connected, but in memory, with a fake mail session. The other startup branches are walked by BB-45 and BB-49 (72.7% of the branches of `node.js` are covered).
- **Google sign-in** (`src/gmail.ts`): its tests use a fake Google server and a fake mail session. The real consent screen, Google's real answers, and whether Gmail accepts the access token have not been seen. Details in `21-spec-gmail-connect.md`.
- **Docker**: the image, `compose.yaml`, and `compose.pantau.yaml` are tested by hand, not automatically.
- **UI**: there are no automated browser tests. The tests only check the HTML and the stylesheet text. Screen width, theme, and keyboard are checked by hand following `10-spesifikasi-tampilan.md`. A manual pass at 375, 768, and 1280 px was done on 18 December (`20-spec-pengujian.md`, section 2.7). The notification panel was opened, closed, and used from the keyboard in one browser, Chrome 156 in the Claude desktop app (section 3). It has not been tried in Safari or Firefox, with a screen reader, or on a real phone.
- **MCP endpoint**: tested with raw JSON-RPC and once with a client from the MCP SDK. Not yet tried with a real client such as Claude Desktop. Rejecting tokens shorter than 32 characters is tested in BB-45. The Docker image with the new dependencies has not been built.
- **AI reader with a real model**: automated tests use a fake model. Ollama with `gemma2:2b` was tried by hand on made-up emails, details in `15-spesifikasi-tinjau-ai.md`. No cloud provider has been called yet.
- **IMAP session** (`src/imap.ts`): its automated tests use a fake client, so the conversation with the mail server is not tested. That was tried by hand against a fake IMAP server, not against Gmail. Details in `14-spesifikasi-sinkron.md`. The automatic sync every few minutes in `src/node.ts` is not tested either.
- **Email classifier notebook**: its contents are not run by automated tests. It was run by hand to the end using 160 made-up rows labeled `[UJI]`, so the only thing proven is that every cell runs, not the quality of the model.
- **Load**: there are no tests with many requests at once.

## List of cases


### White box: receiving and saving email (`src/ingest.ts`)

File: `test/wb-ingest.test.js`

| No. | What is checked |
|---|---|
| WB-01 | ParseIncoming accepts the simplest email |
| WB-02 | ParseIncoming rejects non-objects |
| WB-03 | ParseIncoming rejects an empty messageId or from |
| WB-04 | ParseIncoming rejects optional fields that are not text |
| WB-05 | ParseIncoming accepts headers only as an object of text values |
| WB-06 | Ingest saves a new email and returns "baru" |
| WB-07 | Ingest returns "ganda" for the same messageId |
| WB-08 | Ingest trims spaces around messageId and sender |
| WB-09 | Ingest fills null for missing fields |
| WB-10 | Ingest cuts short fields at 1000 characters |
| WB-11 | Ingest saves a body exactly at the size limit |
| WB-12 | Ingest does not save a body over the limit, but records its size |
| WB-13 | Ingest saves headers as JSON, and drops them if too large |
| WB-14 | An .eml fixture is parsed by postal-mime and saved in full |

### White box: SQLite storage and migrations (`src/store-sqlite.ts`, `src/store.ts`)

File: `test/wb-store-sqlite.test.js`

| No. | What is checked |
|---|---|
| WB-20 | Creates the database folder and runs migrations |
| WB-21 | Opening the same database twice does not repeat migrations |
| WB-22 | SaveEmail returns true for new, false for duplicate |
| WB-23 | Rows read back have the code\'s column names and the default status |
| WB-24 | ListEmails sorts newest first and respects the limit |
| WB-25 | GetEmail returns null for an id that does not exist |
| WB-26 | Text with quotes and SQL is saved as it is |
| WB-27 | A failed migration is rolled back fully and not recorded |
| WB-28 | Non-.sql files in the migrations folder are ignored, order follows the name |

### White box: routes, pages, and counters (`src/app.ts`, `src/web.tsx`, `src/metrics.ts`)

File: `test/wb-app.test.js`

| No. | What is checked |
|---|---|
| WB-30 | /sehat answers "hidup" |
| WB-31 | An empty list shows the empty state |
| WB-32 | The list shows subject, sender, and time in WIB |
| WB-33 | An email without a subject gets a label |
| WB-34 | The email page shows every field |
| WB-35 | The email page: three states of the text body |
| WB-36 | Outside content is shown as text, not tags |
| WB-37 | An id that is not a positive integer gets a 404 |
| WB-38 | A missing address gets a 404 with an explanation page |
| WB-40 | Webhook: the right secret saves, the second submission is "ganda" |
| WB-41 | Webhook: no secret, a wrong secret, and other schemes get a 401 |
| WB-42 | Webhook: an unset secret rejects everything, including an empty secret |
| WB-43 | Webhook: broken JSON and wrong shapes get a 400 |
| WB-44 | Webhook: a body over 5 MB gets a 413 and is not saved |
| WB-45 | The webhook accepts only POST |
| WB-50 | Host names outside the list are rejected on every route |
| WB-51 | Without a host list (Cloudflare), host names are not checked |
| WB-52 | Security headers are set on normal pages and on the 404 |
| WB-60 | Database error: production hides the details |
| WB-61 | Database error: development shows the details |
| WB-62 | A webhook error gets a JSON 500 without details |
| WB-70 | Render uses the Prometheus text format, with statuses sorted |
| WB-71 | Without metrics, /metrics gets a 404 |
| WB-72 | Requests are counted per status, including 403 and 500, except /metrics itself |
| WB-73 | Emails are counted as baru or ganda, rejected ones are not counted |
| WB-74 | /metrics is rejected for unknown host names |
| WB-80 | Frame: Wragad name, side menu and tab bar, skip link, landmarks, draft note in the footer, and the Notifications item as a button that opens the dialog (TP-01..05, LN-12, LN-21, LN-25, PN-01) |
| WB-81 | The list is grouped by WIB day (TP-10, TP-11) |
| WB-82 | Rows hold subject, sender, time, and a human status, with a summary above (TP-12, TP-13, TP-16) |
| WB-83 | Only the gagal status uses the accent, unknown statuses are shown as they are (TP-14, TP-15) |
| WB-84 | Detail: what people read is on top, technical details are folded (TP-20, TP-21) |
| WB-85 | The 500 page has a "Needs action" badge, the 404 page does not (TP-30) |
| WB-86 | Pages load no outside scripts, images, fonts, or stylesheets (TP-40) |
| WB-87 | More lists the pages that do not fit in the tab bar, and More stays marked on them (LN-03, LN-25) |
| WB-270 | Links beside a button or in a notice are 44 px targets, and the number cards stay wide enough for amounts like −Rp12.345.678: one column on a phone, two from 34rem, three across from 48rem without the side menu and from 66rem with it (docs/03) |
| WB-271 | The theme switch: the cookie sets `data-theme`, a bad cookie is ignored, POST /theme sets the cookie and returns to a path inside the app (control characters, `//host`, and full addresses go to the Overview), an oversized body gets a 413, and other sites are refused (LN-40 to LN-44, LN-46) |
| WB-272 | The dark colours are written once and used twice: by the Dark button and by a dark device that has not chosen (LN-45) |

### White box: money, time, forms, and transactions

File: `test/wb-transaksi.test.js`. Tests `src/money.ts`, `src/waktu.ts`, `src/transaksi-form.ts`, the transactions in `src/store.ts`, `src/routes-transaksi.ts`, and `src/web-transaksi.tsx`, with real SQLite in a temporary folder.

| No. | What is checked |
|---|---|
| WB-90 | ParseRupiah accepts plain numbers, thousands dots, and an Rp prefix |
| WB-91 | ParseRupiah rejects commas, fractions, zero, negatives, misplaced dots, and numbers that are too large |
| WB-92 | FormatRupiah uses thousands dots without spaces |
| WB-93 | WibToUtc shifts seven hours and rejects dates that do not exist |
| WB-94 | Months: the range follows WIB, shifting crosses the year boundary, names are in English |
| WB-95 | A valid form becomes transaction fields |
| WB-96 | Form: each wrong field gets its own message, and the old input is returned |
| WB-97 | The form accepts an existing category |
| WB-100 | Storage: add, read, and list within a range, newest first |
| WB-101 | Storage: the same kunci_dedup is not recorded twice, transactions without a key may repeat |
| WB-102 | Storage: edit, delete, restore |
| WB-103 | Storage: the database rejects a zero amount, an unknown direction, and a missing category |
| WB-104 | Storage: categories are unique and sorted, the summary totals by direction and category |
| WB-110 | An empty Transactions screen names its month and the next step |
| WB-111 | An invalid month is replaced by the current month, not an error |
| WB-112 | An empty form holds today, direction out, and no category choice if there are no categories |
| WB-113 | Saving a transaction: redirected to its month, then shown with sign, amount, day, and WIB time |
| WB-114 | Income gets a plus sign and text, no category is written as it is |
| WB-115 | Wrong input: 400, not saved, messages linked to their fields, old input kept |
| WB-116 | Editing a transaction: the form holds old values, then new values are saved |
| WB-117 | Delete then undo: gone from the list, the Undo button appears, then it comes back |
| WB-118 | Missing or invalid transaction IDs get a 404 on every route |
| WB-119 | Forms from other sites or without Origin get a 403 and are not saved |
| WB-120 | Form input is shown as text, not tags |
| WB-121 | A form body over the limit gets a 413 |
| WB-122 | Empty Overview screen: zero totals, then a block that says why and the next step |
| WB-123 | The Overview screen totals expenses and income, then breaks expenses down by category |
| WB-124 | A month with only income shows no empty table |
| WB-125 | The overview shows only the five latest transactions, and a day with no expenses still has a total |
| WB-126 | The Overview is the home page: the old address redirects with its month, and the page steps by month (LN-01, LN-30) |

### White box: provider rules, Senders, and Settings

File: `test/wb-pengaturan.test.js`. Tests `src/providers.ts`, `src/routes-pengaturan.ts`, `src/web-pengaturan.tsx`, and the provider and settings parts of `src/store.ts`.

| No. | What is checked |
|---|---|
| WB-130 | SenderDomain takes the domain from plain and named addresses |
| WB-131 | Classify: the same domain and its subdomains are accepted, look-alike domains are not |
| WB-132 | Classify: an off provider is ignored, reject words win, accept words are required if set |
| WB-133 | Provider form: a full address is cut to its domain, wrong input gets a message |
| WB-134 | Defaults are installed only once: providers the user changed are not overwritten |
| WB-135 | Provider storage: domains are unique when adding and editing, active comes back as a boolean |
| WB-136 | Settings and category storage: values are overwritten, updating rejects duplicate names and saves icon and colour (KT-01) |
| WB-137 | Ingest sets the status by the rules, and without rules everything is baru |
| WB-140 | Senders screen: explains the rules, lists the default providers, and is honest when no email has arrived |
| WB-141 | The Senders screen counts emails per status once some have arrived |
| WB-142 | Adding a provider: saved, shown in the list, and a duplicate domain is rejected with a message on its field |
| WB-143 | Editing a provider: the form is filled, an unchecked box turns it off, unknown IDs get a 404 |
| WB-144 | Missing default providers can be restored without touching the others |
| WB-145 | The webhook uses the saved provider rules |
| WB-150 | Empty Settings screen: name, empty category state, and a note about secrets |
| WB-151 | Display name: saved, shown on the overview, can be cleared again, too long is rejected |
| WB-152 | Categories: add, duplicates rejected with a message, rename keeps icon and colour, empty name rejected, unknown ID 404 |
| WB-153 | Senders and Settings form input is shown as text, not tags |
| WB-154 | Category edit page: icon and colour choices with labels, saved, wrong values rejected (KT-02, KT-03, KT-10, KT-11, KT-12) |

### White box: MCP endpoint

File: `test/wb-mcp.test.js`. Tests `src/mcp.ts` and the `/mcp` route in `src/app.ts`, with JSON-RPC like an MCP client sends.

| No. | What is checked |
|---|---|
| WB-160 | The MCP endpoint does not exist if the token is empty, and rejects a wrong or missing token |
| WB-161 | Initialization names the server, and the tool list has five tools |
| WB-162 | Recording through MCP: saved with source mcp, then readable in the list and summary |
| WB-163 | Wrong input is rejected with a message and not saved |
| WB-164 | Reading an email then recording it: the email is marked read and cannot be recorded twice |
| WB-165 | A very long email body is cut and marked as truncated |
| WB-166 | The email list filters in storage, so a matching older email is not hidden behind newer ones |
| WB-167 | An oversized MCP request body gets a JSON 413, not an HTML page |

### White box: pulling email from Gmail

File: `test/wb-sinkron.test.js`. Tests `src/sync.ts` with a fake mailbox, the pull button on the Inbox page, and `src/imap.ts` with a fake IMAP client.

| No. | What is checked |
|---|---|
| WB-170 | A pull saves new emails with the mailbox time, and asks only for active providers |
| WB-171 | A second pull does not download again and does not duplicate |
| WB-172 | Without an active provider no connection is opened |
| WB-173 | Emails over 5 MB are not downloaded, only their sender and subject are saved |
| WB-174 | One pull is capped, newest first, and the rest are pulled next time |
| WB-175 | Failures are recorded by type, logged, and shown on the page without the original message. Only a refused login adds the link to Settings (SK-31, GC-21) |
| WB-176 | Two calls at once open only one connection |
| WB-177 | An email without a Message-ID gets a fingerprint from its content and is still not duplicated |
| WB-178 | Without a Gmail sync there is no button and no /sync route |
| WB-179 | The pull button runs a pull, returns to the list, and the result is written there |
| WB-180 | A broken pull record counts as never pulled |
| WB-181 | Failing to close the connection does not replace the pull result |
| WB-182 | The IMAP session opens the mailbox read-only, in the All Mail folder if it exists |
| WB-183 | The IMAP session tells apart a rejected login, a failed connection, a rejected search, and a dropped connection |

### White box: connecting Gmail with Google sign-in

File: `test/wb-gmail.test.js`. Tests `src/gmail.ts`, `src/routes-gmail.ts`, and the Gmail card on Settings, with a fake Google (it records every request) and a fake mail session. The requirements are in `21-spec-gmail-connect.md`.

| No. | What is checked |
|---|---|
| WB-273 | The Gmail card: absent where the app has no Gmail sign-in (Cloudflare), three states, and the secret is never shown again. The note at the end of Settings calls the Gmail sign-in an exception only when the card is there (GC-02 to GC-05, SP-12) |
| WB-274 | Connect Gmail sends the browser to Google with a one-time state, a PKCE challenge, and a loopback return address. The three real Google addresses are pinned, and `GOOGLE_BASE_URL` accepts only an address on this computer (GC-10, GC-11, GC-43) |
| WB-275 | The return from Google is accepted once (also when two identical returns arrive at the same moment), only with the right state, in time (10 minutes exactly, not one millisecond more), and only if the owner said yes. Names such as `constructor` are not message codes (GC-12, GC-13, GC-42) |
| WB-276 | The code is exchanged on the server, and only the address and refresh token are saved, never shown or logged. Every incomplete answer saves nothing, and a save that stops halfway never pairs an address with another account's token (GC-14 to GC-16, GC-24) |
| WB-277 | Every pull asks Google for a fresh access token, and tells a refused connection from an unreachable Google, including a good answer whose body cannot be read (GC-20 to GC-24) |
| WB-278 | A connection that Google refuses is shown on Settings and on the Inbox, with a button and a link to connect again. A new sign-in forgets the old refusal, and a refused or failed one does not (GC-03, GC-18, GC-21) |
| WB-279 | Disconnect revokes the token at Google, then removes the address and token but keeps the client (GC-30, GC-31) |
| WB-280 | The three forms are guarded like the others, and the page policy lets a form end at Google and nowhere else (GC-40, GC-41) |

### White box: training data and notebook

File: `test/wb-latih.test.js`. Tests `scripts/ekspor-latih.mjs` and keeps the notebook free of output.

| No. | What is checked |
|---|---|
| WB-190 | The notebook in the repo stores no outputs, because outputs can hold real emails |
| WB-191 | CSV round-trips intact even with commas, quotes, and line breaks |
| WB-192 | Text for the model: HTML tags removed, spaces tidied, and truncated to 4000 characters |
| WB-193 | Export writes one row per email, with the app\'s guess kept apart from the still-empty label |
| WB-194 | Re-export keeps hand labels and recomputes guesses |

### White box: Review screen and AI reader

File: `test/wb-tinjau.test.js`. Tests `src/ai.ts` with a fake model, the Review screen, and adding transactions by hand from the email page. The requirements are in `15-spesifikasi-tinjau-ai.md`.

| No. | Case |
|---|---|
| WB-200 | The message to the model holds sender, subject, WIB time, and the cut body, without headers (TA-11, TA-12) |
| WB-201 | The model reply is checked with the form rules, and the request carries no key in its body (TA-03, TA-20, TA-26) |
| WB-202 | Reading Waiting to be read emails: transactions join the queue, non-transactions are ignored, failures are recorded (TA-10, TA-21..TA-25) |
| WB-203 | A model that cannot be reached stops the reading, the remaining emails stay Waiting to be read (TA-24, TA-36) |
| WB-204 | Review screen: marked in the menu with its waiting count (LN-14, LN-24), the queue, failed emails, and empty states with or without AI (TA-02, TA-30, TA-31, TA-34, TA-37) |
| WB-205 | Review actions: Confirm, Edit, and Not a transaction with Undo, all returning to Review (TA-32, TA-33) |
| WB-206 | A transaction that needs review is not counted until confirmed (TA-35) |
| WB-207 | Recording by hand and reading with AI from the email page (TA-40..TA-43) |

### White box: Accounts

File: `test/wb-akun.test.js`. Tests the balance rule, the Accounts screen, the add and edit forms, and the suggestions on the transaction form. The requirements are in `18-spec-accounts.md`.

| No. | Case |
|---|---|
| WB-220 | Opening balance: empty is zero, a minus sign is allowed, commas and words are rejected |
| WB-221 | Balance: opening balance plus checked income minus checked expenses, matched without case (AK-02) |
| WB-222 | Accounts screen: empty state, then total, list, negative balance in text, and names not set up (AK-10, AK-11, AK-13) |
| WB-223 | Adding and editing an account: saved, wrong input rejected, a rename moves its transactions (AK-03, AK-12) |
| WB-224 | The transaction form suggests the set-up account names (AK-14) |

### White box: Budgets and notifications

File: `test/wb-anggaran.test.js`. Tests budget levels, the notification list and dismissing, the Budgets screen and its forms, and the Notifications page with its counts. The requirements are in `19-spec-budgets-notifications.md`.

| No. | Case |
|---|---|
| WB-230 | Budget levels use whole numbers, and days left count today (NT-01, AG-11) |
| WB-231 | Notices: one per budget at its highest level, then Review, then failed emails (NT-01..NT-04) |
| WB-232 | A dismissed notice returns only when it gets worse, and stale entries are dropped (NT-11) |
| WB-233 | Budgets screen: empty states, spent against the limit, over budget in words, and the total (AG-10..AG-12, AG-14) |
| WB-234 | Adding, changing, and removing a budget, with wrong input rejected (AG-13) |
| WB-235 | Notifications: empty state, count in the menu and the bell, dismiss hides it (NT-10, NT-20, NT-21) |

### White box: notification panel and menu icons

File: `test/wb-panel.test.js`. Tests the Notifications dialog on every page, the list inside it, where Dismiss and the theme switch return to, and the menu icons. The requirements are in `22-spec-notification-panel.md`.

| No. | Case |
|---|---|
| WB-281 | Every page, including the 404 page, carries one closed Notifications dialog with `closedby="any"`, outside `<main>`. Two buttons open it (the bell first, then the menu item), each with `command="show-modal"` and `commandfor="notices"`. No link to `/notifications` is left in the menu or the bar. The Close button is a `method="dialog"` form with the first focus and a name. Buttons show the same pressed feedback as links (PN-01, PN-02, PN-06, PN-08, PN-09) |
| WB-282 | The panel lists what the page lists, with a name that contains a tag escaped. The list sits flush in the panel, not as a card. Dismiss carries the page it was opened on. With nothing to show it says so, and when the page did not count (a failing store, or an error page) it says "not available on this page" instead of "nothing" (PN-03) |
| WB-283 | Dismiss goes back to the page it was pressed on, with its query. `//host`, `/\host`, a full address, a tab character, and an empty value go to the Overview. A form with no destination goes to `/notifications` as before (PN-05, PN-06) |
| WB-284 | Menu icons: one 2 px round line style on a 24 grid, solid only for the open page (shapes marked `isi` fill, details marked `ko` take the item's background), a house, a card with a list, a card with a stripe, and three bars for the four shared pages, and no icon without a text or a name on any page (IK-01, IK-02, IK-03, IK-05) |
| WB-285 | A page that answers a failed POST sends Dismiss and the theme switch to the Overview, because its own address has no GET route. A page opened with GET keeps its own address, query included (PN-05) |

### White box: branches the other tests skipped

File: `test/wb-cabang.test.js`. The list came from the per-branch coverage report, see `20-spec-pengujian.md` section 1.1.

| No. | Case |
|---|---|
| WB-240 | An account name over the limit, a taken name on edit, and unknown IDs are all refused (AK-03, AK-12) |
| WB-241 | The account edit page shows a positive, a negative, and a zero opening balance as typed (AK-12) |
| WB-242 | A second budget for the same category, and unknown budget IDs, are refused (AG-13) |
| WB-243 | A provider cannot be renamed to a taken domain, and defaults say whether anything was restored |
| WB-244 | Category rules: a twin name, a long name, a taken rename, and an unknown ID |
| WB-245 | Review notices and the read summary come from the address, and unknown values are ignored (TA-30..TA-37) |
| WB-246 | Reading emails: unknown IDs get a 404, a model failure is reported, any other error is not hidden (TA-40..TA-43) |
| WB-247 | The model reply: broken JSON, no reason, wrong shape, no body, and an oversized or non-text reply (TA-20..TA-26) |
| WB-248 | An IMAP envelope with missing parts becomes nulls and zeros, and a missing email body is an error |
| WB-249 | If opening the mailbox fails after connecting, the connection is closed before the error goes up |
| WB-250 | Pulling: emails without From, Message-ID, or envelope data, a failure that is not an Error, and a junk last-pull record |
| WB-251 | If counting for the menu fails, the page still opens with no counts and the cause is logged |
| WB-252 | An email without a subject has a title, and the last-pull note uses plural wording |
| WB-253 | MCP: the summary defaults to the current WIB month, and an HTML-only email is read as HTML |
| WB-254 | A budget save that loses a race to another save shows a message on the category field (AG-13) |
| WB-255 | CSV: a last row without a line break is kept, missing values become empty cells, and a failed write leaves no temp file |
| WB-256 | The Transactions list puts same-day transactions in one card and different days in separate cards |

### White box: independent paths

File: `test/wb-jalur.test.js`. One test per function, one path per decision, named P1, P2, and so on, see `20-spec-pengujian.md` section 1.2.

| No. | Case |
|---|---|
| WB-260 | `parseBalance`, V(G)=6 |
| WB-261 | `budgetLevel`, V(G)=3, plus both sides of the 75, 90, and 100 boundaries |
| WB-262 | `buildNotices`, V(G)=6 |
| WB-263 | `classify`, V(G)=7 |
| WB-264 | `updateAccount`, V(G)=4 |
| WB-265 | `readDismissed`, V(G)=7 |
| WB-266 | `ingest`, V(G)=15, eleven scenarios |
| WB-267 | Budget spending counts only confirmed, undeleted expenses of its category in its month (AG-02) |
| WB-268 | The budget status line, with a fixed clock: per-day amount, the last day, nothing left, and over (AG-11, AG-12) |

### Black box: real server over HTTP

File: `test/bb-server.test.js`

| No. | What is checked |
|---|---|
| BB-01 | The server starts and /sehat answers |
| BB-02 | Without NODE_ENV, the app runs as production |
| BB-03 | A new user sees an empty list |
| BB-04 | The webhook rejects requests without a secret or with a wrong secret |
| BB-05 | A sent email appears in the list and can be opened |
| BB-06 | Sending the same email again adds no row |
| BB-07 | Malformed submissions are rejected with a message |
| BB-08 | Submissions over 5 MB are rejected |
| BB-09 | Dangerous content is shown as text |
| BB-10 | Wrong addresses get a 404 with a way back |
| BB-11 | Methods other than the provided ones get a 404 |
| BB-12 | Unknown host names are rejected, default names are accepted |
| BB-13 | Security headers are sent and CORS is closed |
| BB-14 | The secret never appears in the log |
| BB-15 | SIGTERM stops the server cleanly, and data survives a restart |
| BB-16 | ALLOWED_HOSTS adds accepted host names |
| BB-17 | Without WEBHOOK_SECRET, the webhook rejects everything and says so in the log |
| BB-18 | NODE_ENV=development is written to the log |
| BB-19 | /metrics serves counters and they go up after requests |
| BB-20 | /metrics contains no email content |
| BB-21 | Adding a transaction through the form, seeing it in the list and in the overview |
| BB-22 | Forms from other sites are rejected and change no data |
| BB-23 | Transactions survive a server restart, then can be deleted and restored |
| BB-24 | The side menu and the tab bar lead to pages that all exist, and the two Notifications buttons point at a dialog that is on the page (LN-12, LN-21, PN-01) |
| BB-25 | Email from a recognized provider is not processed yet, email from other senders is ignored |
| BB-26 | A provider turned off on the Senders screen makes its emails ignored, and that rule persists |
| BB-27 | A category added in Settings appears in the transaction form |
| BB-28 | Until Gmail is connected there is no pull button and no /sync route |
| BB-29 | The old Indonesian page addresses get a 404, not a redirect |

### Black box: derived from the specifications

File: `test/bb-spesifikasi.test.js`. Written from `12` and `15` to `19` with equivalence partitioning, boundary values, a decision table, and state transitions. The method and the breakage table (N1 to N14) are in `20-spec-pengujian.md`, section 2.

| No. | What is checked |
|---|---|
| BB-30 | Amount partitions: whole rupiah, thousand dots, `Rp`, decimals, negative, zero, empty, letters, and the largest amount plus one (TR-01, TR-02) |
| BB-31 | Date and time partitions: real values saved, impossible dates and times refused (TR-04) |
| BB-32 | A month is counted in WIB: the turn of a month and of a year (TR-05) |
| BB-33 | Direction is a sign and a word, not only colour, and Overview totals follow it (TR-31, TR-40) |
| BB-34 | Account form: opening balance writings, name length, a name used twice (AK-12) |
| BB-35 | A balance follows its transactions across screens, "Not set up yet", and a rename keeps it (AK-02, AK-03, AK-10, AK-11) |
| BB-36 | Budget form partitions and which categories are offered (AG-13, AG-14) |
| BB-37 | Notification level for a budget of Rp10.000 at 7.499, 7.500, 8.999, 9.000, 9.999, 10.000, and 12.000 spent (NT-01, AG-12) |
| BB-38 | A dismissed notification returns only when it gets worse (NT-10, NT-11) |
| BB-39 | Review states: waiting, confirm, not a transaction with undo, edit (TA-21, TA-32, TA-33, TA-35) |
| BB-40 | A failing model: junk is a failed email, a model that answers with an error stops the read, email headers and the Message-ID are not sent, and the key stays out of pages and the log (TA-03, TA-11, TA-23, TA-24) |
| BB-41 | Category colour and icon partitions (colours 1 and 7 saved, 0 and 8 refused, an icon off the list refused), the error points to the right field, and a name-only save keeps them (KT-03, KT-12) |
| BB-42 | Accounts, budgets, and dismissed notifications survive a restart (AK-01, AG-01, NT-11) |
| BB-43 | New forms refuse other sites, unknown IDs get a 404, POST-only routes do not answer GET (TR-50, TR-53) |
| BB-44 | Names typed by the owner are shown as text on every new page (TR-51) |
| BB-45 | Startup settings decide what exists: AI reader, MCP endpoint, token length, and the ignored Gmail environment values, with the automatic pull staying silent (TA-01, GC-01, GC-23) |
| BB-46 | MCP tools and web screens agree on a transaction recorded over MCP (TR-14, TA-35) |
| BB-47 | One email moves the Review count, the account balance, the budget, and the bell in turn (TA-35, AK-02, AG-02, NT-01, NT-20) |
| BB-48 | Light and Dark: the choice is a cookie that every page follows, it survives a restart, and other sites cannot change it (LN-40, LN-41, LN-44) |
| BB-49 | Connect Gmail end to end against a fake Google: the redirect, a wrong or replayed return, the exchange, the pull button without a restart, a restart, Disconnect, connecting again with the saved secret, a refused exchange, and no secret on any page or in the log (GC-01 to GC-30) |
| BB-50 | The Notifications panel is on every page with the same list and the count on the bell. Dismiss from the panel returns to the page it was pressed on. A form that failed ends on the Overview, not on a page that does not exist. A destination outside the app is not followed, and another site cannot dismiss (PN-01, PN-03, PN-04, PN-05) |
