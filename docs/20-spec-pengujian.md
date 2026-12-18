# Testing: white box and black box

How Wragad is tested on purpose, and what each technique found. The list of every case is in `08-kasus-uji.md`. This file explains the method and keeps the evidence.

Testing was added in two steps. The first step is white box (section 1). The second step is black box (section 2). Section 3 is the notification panel, which got both kinds from the start.

## 1. White box

White box means the tests are written by reading the code. Three techniques are used, from cheapest to most demanding.

### 1.1 Branch coverage

**Question:** is there any `if`, `?:`, `&&`, `||`, or `??` whose two sides have never both run in a test?

**Method.** Node's test runner lists every branch that never ran:

```bash
npm run build && node --test --experimental-test-coverage --test-reporter=lcov \
  --test-reporter-destination=lcov.info "test/*.test.js"
```

In the `lcov.info` file, a line `BRDA:<line>,<block>,<branch>,0` is a branch that never ran. The line numbers are lines of `dist/*.js`, because the tests load the compiled files.

**Before and after the first white box pass (18 December 2026, pull request 19):**

| | Lines | Branches |
|---|---|---|
| Before | 98.2% | 92.0% |
| After | 99.0% | 96.5% |

Later work (black box tests, the notification panel, the Gmail sign-in) moved the numbers again. The current ones are in `08-kasus-uji.md`, under "Latest results".

The branches found, and the test that now runs each one that has a visible effect:

| Branch | Test |
|---|---|
| An account name over 100 characters, a rename to a taken name, and unknown account IDs | WB-240 |
| The edit page shows a positive, a negative, and a zero opening balance as typed | WB-241 |
| A second budget for one category, unknown budget IDs, and a save that loses a race to another save | WB-242, WB-254 |
| A provider renamed to a taken domain, and restoring defaults when nothing is missing | WB-243 |
| Category rules: a twin name, a long name, a taken rename, an unknown ID | WB-244 |
| Review notices and the read summary taken from the address | WB-245 |
| Reading emails: unknown IDs, a model failure, a bug that must not be hidden, in one email and in a batch | WB-246 |
| The model reply: broken JSON, no reason, wrong shape, no body, too large, a throw that is not an `Error` | WB-247 |
| IMAP: an envelope with missing parts, a missing body, and closing the connection when opening the mailbox fails | WB-248, WB-249 |
| Pulling: no From or Message-ID, a header-only email without data, a close that fails with plain text, a junk last-pull record | WB-250 |
| Counting for the menu fails, and the page still opens | WB-251 |
| An email without a subject, and the plural wording of the last-pull note | WB-252 |
| MCP: the default month, and an email that only has HTML | WB-253 |
| The Transactions list groups same-day transactions in one card | WB-256 |
| CSV with no final line break, missing values, and a failed write that leaves no temp file | WB-255 |

**Branches left on purpose.** Each one is a default value or a guard that no input can reach:

| Where | Why it stays |
|---|---|
| `src/node.ts`, the automatic pull and read after startup (72.7% of branches overall) | The timer runs whenever the interval is above zero, and each turn returns at once when Gmail is not connected. BB-45 covers that with the default interval. A turn with Gmail connected (the pull, the AI read, and the handler around them) would sign in to the real `imap.gmail.com` with a made-up address, so no test lets it happen. BB-49 sets the interval to 0 for that reason: its first version did dial Google. The rest of the startup (AI on or off, MCP closed or open, token length, the old Gmail values) is walked by the black box tests in section 2, whose server processes do count in the coverage number. |
| `src/gmail.ts`, `options.urls ?? GOOGLE_URLS` and `options.openMail ?? openImap` (98.2% of its branches) | `node.ts` always passes the URLs, so the first default is never used by the app. The second is the real mail connection, which the tests replace with a fake session on purpose. |
| `scripts/ekspor-latih.mjs`, the part that runs when the script is started directly | Same reason: it only runs from the command line. |
| `text ?? ''`, `value ?? null`, and similar default operands in routes and pages | Both sides give the same visible result for the inputs that exist. A test would only restate the code. |
| `src/mcp.ts`, `saved ? describe(saved) : { id }` | The transaction was just written one line earlier, so reading it back cannot return nothing. |
| `src/notifikasi.ts`, `err instanceof Error ? ... : err` inside `readDismissed` | Everything that can throw there is an `Error`, so the second side is unreachable. |

### 1.2 Basis path testing

**Question:** for the functions with the most decisions, is there a test for each independent path through them?

**Cyclomatic complexity, V(G).** The number of independent paths through a function: the number of decisions plus one. Decisions counted here: `if`, `?:`, `&&`, `||`, `??`, a loop, and a `catch`. Optional chaining (`?.`) is not counted. V(G) is the size of a set of independent paths that reaches every decision both ways, so it is a ceiling on the tests needed. A single test can flip more than one decision, so fewer tests can be enough, and extra boundary cases can be added on top.

**Method.** For each function, list the decisions, pick a baseline path, then write one path that flips each decision. Each path is a code (P1, P2, ...) in the test name.

| Function | V(G) | Paths | Test |
|---|---|---|---|
| `parseBalance` (`src/money.ts`) | 6 | P1 zero, P2 empty, P3 positive, P4 negative, P5 bad positive, P6 bad negative | WB-260 |
| `budgetLevel` (`src/notifikasi.ts`) | 3 | P1 no level reached, P2 a level reached. Extra cases at 75%, 90%, and 100% with both sides of each, because the search runs over three levels | WB-261 |
| `buildNotices` (`src/notifikasi.ts`) | 6 | P1 nothing, P2 budget under 75%, P3 75 to 99%, P4 100%, P5 waiting, P6 failed, plus singular and plural | WB-262 |
| `classify` (`src/providers.ts`) | 7 | P1 unknown domain, P2 inactive, P3 plain match, P4 reject word, P5 accept word missing, P6 accept word present, P7 subdomain | WB-263 |
| `updateAccount` (`src/store.ts`) | 4 | P1 unknown ID, P2 taken name, P3 same name, P4 rename moves the transactions | WB-264 |
| `readDismissed` (`src/notifikasi.ts`) | 7 | P1 null, P2 empty, P3 valid, P4 bad JSON, P5 not an object, P6 `null`, P7 array | WB-265 |
| `ingest` (`src/ingest.ts`) | 15 | P1 minimal, then one change each: text, HTML, too big, headers, headers too large, envelope sender, subject, provider rules, mailbox time, duplicate | WB-266 |

`ingest` has many decisions because most are default values for optional fields. Eleven scenarios are enough to run both sides of all of them.

Two more tests came out of this work. WB-267 checks what a budget counts as spending: confirmed expenses of its own category in its own month, and nothing else. WB-268 fixes the clock and checks the status line wording. The older budget test accepted both "N days left" and "last day", so it passed whatever the date was.

### 1.3 Mutation testing

**Question:** do the tests fail when the code is wrong?

**Method.** Change one thing in the code, run every test, write down which tests fail, then undo the change. A change that no test notices is a hole in the tests. It was done for the code added in the last three pull requests (Accounts, Budgets, Notifications). The first ten breakages, from 6 December, are in `08-kasus-uji.md`.

| No. | Breakage introduced | Caught by |
|---|---|---|
| M1 | Budget level: exactly 75%, 90%, or 100% no longer counts | WB-230, WB-231, WB-235, WB-261, WB-262 |
| M2 | The lowest level is picked instead of the highest | WB-230, WB-231, WB-235, WB-261, WB-262 |
| M3 | A dismissed notice with the same weight shows again | WB-232, WB-235 |
| M4 | Old dismissed entries are never removed | WB-232 |
| M5 | A Review notice appears with nothing waiting | WB-262 |
| M6 | Unchecked transactions count toward an account balance | WB-221 |
| M7 | Renaming an account to a taken name is allowed | WB-264 |
| M8 | Renaming an account no longer renames its transactions | WB-223, WB-264 |
| M9 | A minus sign on the opening balance is ignored | WB-220, WB-223, WB-260 |
| M10 | Days left no longer counts today | WB-230, WB-268 |
| M11 | Income counts as spending against a budget | WB-267 |
| M12 | Deleted transactions count against a budget | WB-267 |

**What it found.** On the first run, M11 and M12 were not caught by any test, and M5 and M7 were caught by no test that existed before this work. All four are covered now. M7 matters most: without the name check, the old tests still saw the rename refused, but the account's transactions had already been moved to the other account's name.

**The Gmail sign-in (document 21), 18 December 2026.** The same method for `src/gmail.ts`, `src/routes-gmail.ts`, the Gmail card, the page policy, and the startup log. One difference: each breakage was run against the whole suite (about 10 seconds), not only the new tests, so a catch by any test counts. The first 46 breakages were picked for what would hurt most: the checks that keep the sign-in from being forged or replayed, the secrets, and the difference between "Google refused" and "Google is unreachable". A row with several numbers groups breakages of the same kind, each run on its own.

| No. | Breakage introduced | Caught by |
|---|---|---|
| G1 | The state in the return is not compared with the saved one | WB-275, BB-49 |
| G2 | The one-time state is not removed after use | WB-275, WB-276, BB-49 |
| G3 | The state is removed only after the owner said yes, so a refusal leaves it | WB-275 |
| G4 | A started sign-in never expires | WB-275, BB-49 |
| G5, G6 | The 10-minute limit is off by one in either direction: exactly 10 minutes refused, or one millisecond more accepted | WB-275 |
| G7 | The PKCE challenge is the verifier itself, not its hash | WB-274, BB-49 |
| G8 | The PKCE method is not sent | WB-274, BB-49 |
| G9 | The PKCE verifier is not sent when the code is exchanged | WB-276, BB-49 |
| G10 | The client secret is put in the address the browser is sent to | WB-274, BB-49 |
| G11, G12 | The request does not ask for offline access, or does not force the consent screen | WB-274 |
| G13, G14 | The scope loses `openid email`, or asks for Drive as well | WB-274, BB-49 |
| G15 | The return address keeps `localhost` instead of `127.0.0.1` | WB-274, WB-276 |
| G16 | The return address drops the port | WB-274, BB-49 |
| G17 | The refresh token is written to the error log | WB-276, WB-277, BB-49 |
| G18 | The refresh token is written to the normal log | BB-49 only |
| G19 | The authorization code is written to the log when the exchange fails | WB-276, BB-49 |
| G20 | Google's error text is trusted as it comes, not reduced to a code | WB-277 |
| G21 | An "email" without an at sign is accepted as the address | WB-276 |
| G22 | The access token is kept and reused by the next pull | WB-277 (survived at first) |
| G23, G24 | Every Google failure counts as unreachable, or every one is blamed on the owner | WB-277 |
| G25, G26, G27 | Status 500, status 429, or a dropped connection no longer counts as unreachable | WB-277 (G25 survived at first) |
| G28 | Disconnect never calls Google's revoke address | WB-279, BB-49 |
| G29, G30, G31 | After Disconnect the token stays, the client secret goes too, or the address stays | WB-279, BB-49 (G31 survived at first) |
| G32 | Disconnect says it worked when Google could not be reached | WB-279 |
| G33 | An address without a token counts as connected | WB-273 (survived at first) |
| G34 | The card says a secret is saved when none is | WB-273 |
| G35 | The secret field is a visible text box | WB-273 |
| G36 | The two POST forms have no size limit | WB-280 |
| G37, G38 | An empty secret is accepted when none is saved, or a client ID of any length | WB-273 |
| G39 | Every return from Google ends on "connected" | WB-275, BB-49 |
| G40, G41 | The page policy blocks Google, or lets a form end on any https address | WB-280 |
| G42 | The old Gmail values in the environment are ignored without a word | BB-45 |
| G43 | The automatic pull runs even when Gmail is not connected | BB-45 |
| G44 | Requests to Google have no time limit | WB-277 (survived at first) |
| G45 | An empty secret field overwrites the saved secret | WB-273, BB-49 |
| G46 | A network error while talking to Google is thrown instead of handled | WB-276, WB-277, WB-279 |
| G47, G57 | A new sign-in leaves the old refusal in place (the call is missing, or it does nothing) | WB-278 |
| G48, G49 | Two identical returns at the same moment both reach Google (the check or the marker is missing) | WB-275 |
| G50 | A good answer with an unreadable body counts as a login problem | WB-277 |
| G51 | Every unreadable answer counts as a network problem, even a refusal | WB-276, WB-277 |
| G52, G60 | A message code is looked up without checking it belongs to the table (`constructor`), or an unknown code shows another message | WB-275, WB-278 |
| G53, G54 | `GOOGLE_BASE_URL` accepts any address, or any text that contains a local address | WB-274 |
| G55 | The Inbox notice has no link to Settings | WB-175, WB-278 |
| G56 | The "Gmail sign-in is the exception" sentence shows without a Gmail card | WB-273 |
| G58 | A refused or failed return wipes the old refusal too | WB-278 |
| G59 | The Inbox notice sends the owner to Settings for every kind of failure | WB-175 |
| G61 | The new address is written before the new token (the clearing is kept) | WB-276 |
| G62 | The old address is not cleared before the new token is written (the order is kept) | WB-276 |

**Sixteen more (G47 to G62), after the pull request review.** The reviewer found real gaps, so each fix got its own breakage before it was trusted. All 16 were caught in the end. G59 took three tries. The first did not compile, because TypeScript saw that its test could never be true. The second (`true &&`) was caught only by BB-45, a test about something else, so WB-175 now also checks that a failure other than a refused login has no link, and the third run was caught by it. The reconnect fix can be broken two ways: by never forgetting the old refusal (G47, G57), or by forgetting it too early (G58). The second way needed a test of its own, a refused return that must leave the warning in place, and that test was written before G58 was run. G61 and G62 came from the second review round: a reconnect that stops halfway could leave the new address with the old account's token. WB-276 now stops the save at the token write and at the final address write, and checks that an address is never paired with a token that belongs to another account. The fix has two halves, the clearing and the order, and each breakage undoes one of them: G61 only changes the order, G62 only drops the clearing.

**What the first 46 found.** Five survived the first run, and each one was a test that looked at the wrong thing:

- **G22, an old access token reused.** The fake Google handed out the same access token every time, so a reused one looked the same as a new one. Each answer now carries a new token and the test checks the order they reach the mail session.
- **G25, status 500.** The tests had a 429 and a 503 but never a plain 500, the edge of "500 and above". It is there now.
- **G31, the address left behind.** Disconnect was only checked through the card status, and the status needs both the address and the token, so a leftover address was invisible. The test now reads the address from the database.
- **G33, an address without a token.** No test had a save that stopped halfway. WB-273 now sets each half alone and checks the card does not say "Connected".
- **G44, no time limit.** Nothing proved that a request to Google gives up. WB-277 swaps the timer for one that has already run out and checks the limit (15 000 ms) and that a timeout counts as "cannot connect".

**A limit of these tests, found by G18.** The white box tests only watch `console.error`, so a token printed with `console.log` is caught only by BB-49, which reads everything the real process writes. That is enough for now, but a new `console.log` near the token would have one guard, not two.

**Not tried on purpose.** Comparing the state with `===` instead of `timingSafeEqual` gives the same answer for every input; only the timing differs, and a test cannot see that. The real Google, the real consent screen, and whether Gmail accepts the access token are outside what any of these tests can reach (see document 21).

**One unrelated failure.** BB-17 (the webhook secret, nothing to do with Gmail) failed once, in the run for G2, and passed when the same change was run again. It waits at most 5 seconds for the server to start, so a slow start under load is the likely cause. It was not investigated further. BB-45 (the startup settings, including the quiet automatic pull) also failed once, in the first run of G62, next to WB-276, and passed when G62 was repeated. G62 only changes the order of two writes in a sign-in that BB-45 never starts, so the change itself is not the cause. BB-45 was then run 22 more times (10 alone, 12 four at a time) and passed every time. The cause of the two failures is not found.

## 2. Black box

Black box means the tests are written from the specification and never from the code. The cases in `test/bb-spesifikasi.test.js` (BB-30 to BB-47) were derived from `12-spesifikasi-transaksi.md` and `15` to `19`. The code was read only afterwards, to pick the exact limits and to choose the breakages in section 2.6. Each one starts the real server (`node dist/node.js`) on a random port with a temporary database and talks to it only over HTTP, like a browser or the webhook would. The older BB-01 to BB-29 do the same for the first two phases.

Four techniques were used, each where the spec calls for it.

### 2.1 Equivalence partitioning and boundary values

**Question:** which inputs behave the same, and exactly where does the behaviour change?

**Method.** For each form field, split the possible inputs into classes that the spec treats alike, then test one value per class and the values on each side of every edge. The classes below come from the spec text, not from the code.

| Field | Classes | Edges tried | Case |
|---|---|---|---|
| Amount | valid: `1`, `25000`, `25.000`, `Rp25.000`; invalid: empty, `0`, `-5`, comma forms (`25,000`, `25,5`), letters | 0 and 1; 999.999.999.999 saves, 1.000.000.000.000 is refused | BB-30 |
| Date | real dates (including 29 February 2028), impossible dates (`2026-02-29`, `2026-02-30`, `2026-04-31`, month 13, month 00), letters, empty | 28 February against 29 and 30; a leap year against a normal one | BB-31 |
| Time | `00:00`, `23:59`; invalid: `24:00`, `12:60`, `99:99`, letters, empty | 23:59 against 24:00; minute 60 | BB-31 |
| Month turn | transactions at 23:59 on the last day and at 00:00 or 00:30 on the first day, of a month and of a year (times as typed, in WIB) | 31 December 23:59 against 1 January 00:30 | BB-32 |
| Account opening balance | empty, `0`, `1.250.000`, `-50.000`, `−50.000`; invalid: `1,5`, `abc`, `--5`, `-`, `1.25` | empty against `0` | BB-34 |
| Account name | empty, within the limit, over the limit (the limit is read from the form), the same name with other capitals | exactly the limit, and the limit plus one | BB-34 |
| Budget limit | `1`, `500.000`, and `2.500.000` (on edit) saved; invalid: `0`, empty, `-5`, `1,5`, `abc` | 0 against 1 | BB-36 |
| Budget category | one without a budget, one that already has one, one that does not exist, none picked | the category list after each save | BB-36 |
| Category colour | the form offers 1 to 7; 1 and 7 saved; invalid: `0`, `8`, `07`, `1.5`, `abc`, `-1` | 7 saves, 8 is refused | BB-41 |
| Category icon | the form offers at least ten; one from the list saved, a name off the list refused | on the list against off it | BB-41 |

### 2.2 Decision table

**Question:** for every combination of conditions, does the system do what the spec says?

**Method.** BB-37 adds spending to one budget of Rp10.000 step by step, stopping on both sides of its three edges, and reads the level and the bell after each step. BB-38 adds the second condition (was this level dismissed before?).

| Spent of Rp10.000 | Level shown | Bell |
|---|---|---|
| Rp7.499 | none | no notice |
| Rp7.500 | 75% | 1 notice |
| Rp8.999 | 75% | 1 notice |
| Rp9.000 | 90% | 1 notice |
| Rp9.999 | 90% | 1 notice |
| Rp10.000 | whole budget | 1 notice |
| Rp12.000 | whole budget, over | 1 notice |

| Level reached | Dismissed before? | Result |
|---|---|---|
| same as dismissed | yes | stays hidden |
| worse than dismissed | yes | comes back |
| any | no | shown |

### 2.3 State transitions

**Question:** after each action, is the item in the state the spec says, and can the user get out of it?

**Method.** BB-39 follows emails through the Review screen: waiting, then confirmed; a second one marked not-a-transaction and brought back with Undo; and the same one edited and saved. After the steps that matter it checks the Inbox, the Review list, the Transactions list, the Overview totals, and the balance of the account the transaction was paid from. BB-40 follows an email whose reading fails. BB-47 chains the features: one email moves the Review count, then an account balance, a budget level and the bell in turn, then a dismissal, a delete and a restore.

### 2.4 Behaviour at startup

BB-45 starts the server with different environments and checks what exists: no AI settings (the Review reader is off), no MCP token (the endpoint is closed), a token shorter than 32 characters (refused, and the token is not written to the log), and the old Gmail values in the environment (ignored, with one line in the log, and the automatic pull stays silent because nothing is connected). BB-49 then walks the Connect Gmail flow against a fake Google, including a restart. This was a hand-tried gap listed in `08-kasus-uji.md` until now.

### 2.5 Cases that cut across features

BB-33 (a sign and a word, not only colour), BB-42 (everything survives a restart), BB-43 (other sites are refused, unknown IDs get a 404, POST-only routes do not answer GET), BB-44 (names are shown as text), BB-46 (a transaction recorded over MCP appears in the web screens) and BB-47.

### 2.6 Did the black box tests guard anything? Mutation testing again

The same method as section 1.3, but the question is whether these tests, and only these, notice a break. Each breakage was made in `src/`, `bb-spesifikasi` alone was run, and the change was undone.

| No. | Breakage introduced | Caught by |
|---|---|---|
| N1 | The largest allowed amount (999.999.999.999) is refused | BB-30 |
| N2 | A zero amount is accepted | BB-30, BB-36 |
| N3 | Dates are read as UTC instead of WIB | BB-31, BB-32 |
| N4 | A date that does not exist (30 February) is shifted into March | BB-31, BB-46 |
| N5 | Any icon name is accepted | BB-41 |
| N6 | Colour 8 is accepted | BB-41 (after it was made stricter, see below) |
| N7 | Transactions waiting in Review appear in the Transactions list | BB-39 |
| N8 | Transactions waiting in Review are counted in the Overview | BB-39 |
| N9 | Confirm leaves the transaction waiting | BB-39 |
| N10 | A short MCP token opens the endpoint (minimum 8 instead of 32) | BB-45 |
| N11 | Account names are matched with case | BB-35 |
| N12 | Exactly 75, 90, or 100% does not count | BB-37, BB-38, BB-42 |
| N13 | Dismissing a notice does nothing | BB-38, BB-42, BB-47 |
| N14 | Undo does not bring a deleted transaction back | BB-39, BB-47 |

**What it found.** N6 survived the first version of BB-41. Colour 8 was still refused, by the database `CHECK`, but the error appeared on the name field instead of on the colour. The user would see the wrong message. BB-41 now also checks which field the error points to (`aria-describedby`), and N6 is caught. No product code had to change for this one: the test was too weak, not the app.

### 2.7 Exploratory pass in a browser

A person (here, the agent driving a browser) uses the app without a script, to find what automated HTTP tests cannot see: how a page looks and feels. It was done on a sandbox server with a local fake AI model, using only made-up data marked `[UJI]`. Nothing real was sent anywhere.

Pages visited at 375 px: Overview, Transactions, New transaction, Accounts, one account, Budgets, one budget, Review, Inbox, Settings, one category, More, Notifications. Also 768 px and 1280 px. None had horizontal scrolling. Three problems were found, all fixed in pull request #20:

| No. | Found | Where | Fix |
|---|---|---|---|
| E1 | The Net amount `+Rp4.778.000` broke in the middle of the number | Overview, 375 px | Number cards now stack on a phone; the layout has one column, two from 34rem, three only from 48rem (66rem with the side menu). Checked at 12 widths from 375 to 1280 px with `−Rp12.345.678` in the Net card: always one line. |
| E2 | Edit links were 28 px wide | Review and the Settings category list | At least 44 x 44 px |
| E3 | The link at the end of a notice was 19 px tall | Notice below a page title | At least 44 px tall |

WB-270 keeps all three from coming back. While the fix was in review, two more gaps were found in the first attempt (three columns started too early between 34rem and 48rem and, with the side menu, between 60rem and 66rem). Both are closed and are now locked by the same test.

The Gmail card (document 21) was explored the same way on 18 December 2026, against fake servers on this machine and one request to the real Google with a made-up client ID. What was seen is in "Tried by hand" in document 21. It found one problem: the form action ended in `#gmail` so that a wrong form would stop at the card, and the browser carried that fragment over the redirect, so Google's address ended with it too. The action has no fragment now, and the first wrong field takes focus. WB-273 locks both.

**Observation, not a bug.** In the Notifications screen, budgets are ordered by category, not by how bad they are. The spec does not ask for an order, so nothing was changed. If the owner wants the worst first, it needs a spec line first.

### 2.8 What the black box pass does not cover

A real phone, a screen reader, the Cloudflare D1 runtime, real bank emails, real Gmail, cloud AI providers, and load. These are listed in `08-kasus-uji.md` under "Not tested yet".

## 3. The notification panel and the menu icons

Added the same day, with the spec in `22-spec-notification-panel.md`. New tests: WB-281 to WB-285 in `test/wb-panel.test.js`, and BB-50 in `bb-spesifikasi`. Four older tests changed. WB-80, WB-235, and BB-24 changed because Notifications stopped being a link, and BB-44 because the panel puts the same text on every page.

### 3.1 Breaking the panel and icon code

The same method as section 1.3. The tests that exercise the panel were run (`wb-panel`, `wb-app`, `wb-anggaran`, `bb-server`, and BB-50), one breakage at a time, with the file restored after each. P1 to P10 were made up for the check. P11 is a real fault that review found after the first push.

| No. | Breakage introduced | Caught by |
|---|---|---|
| P1 | `closedby="any"` removed, so a click outside does nothing | WB-281 |
| P2 | The invoker command says `show-popover` instead of `show-modal` | WB-80, WB-235, WB-281 |
| P3 | The invoker points at an id that does not exist | WB-80, WB-235, WB-281, BB-24 |
| P4 | Dismiss ignores the page it was pressed on | WB-283, BB-50 |
| P5 | Dismiss follows the destination without the safety check | WB-283, BB-50 |
| P6 | The icon stroke goes back to 1.75 px | WB-284 |
| P7 | The Overview icon has no shape that fills | WB-284 |
| P8 | A failed count shows "Nothing needs your attention" | WB-282 |
| P9 | The panel always sends Dismiss back to the Overview | WB-282, BB-50 |
| P10 | Notifications is a link again | WB-80, WB-235, WB-281, BB-24, BB-50 |
| P11 | The way back is the address of the page even when that page answers a POST (a real fault, found in review; the tests were written first and failed on it) | WB-285, BB-50 |

**What it found.** Nothing survived the ten made-up breakages, but the first run said everything did. The script looked for `not ok` lines and this Node prints `✖` instead, so it saw no failures at all. Ten survivors out of ten, including the one that turns the button back into a link, was the sign that the script was wrong and not the tests. It was fixed and rerun. Two weaknesses in the tests themselves were also found while writing them. A pattern that cut out "the dialog" started at the word `<dialog>` inside a comment in the stylesheet, so the helper now drops the `<style>` block first and the comment no longer holds the tag. And the older tests matched "Nothing needs your attention" against the whole page, which the panel now satisfies on every page, so WB-235 and BB-44 read `<main>` and the dialog apart.

### 3.2 Browser pass

Done by hand, in one browser. The checks and results are in the "Tried by hand" table of the spec. What it covers: opening, closing three ways, focus, keyboard, 375 px, Light and Dark, the error page, and the solid icons. What it does not: other browsers, a screen reader, a real phone. The design check run after the merge found one gap the browser pass could not show: the new buttons had no pressed feedback, which the Notifications link they replaced had. PN-09 and one assertion in WB-281 now hold it, and WB-281 failed before the fix.

### 3.3 What review found

The review bot found a real fault that the ten breakages did not cover. `render()` took the way back for the Dismiss and Light and Dark buttons from the address of the page, whatever the method. A form that fails validation is shown as the answer to a POST, and some of those addresses (`/settings/name`, `/settings/categories`, `/transactions/:id/confirm`) have no GET route. Pressing Dismiss there ended on "Page not found". The Light and Dark buttons from the earlier theme change had the same fault. WB-285 and one more step in BB-50 were written first and failed on exactly that, then passed once `render()` sent such pages back to the Overview. The other seven findings were about the documents and are fixed: a sentence that said the panel shows the list on every page, test counts that did not add up, four rows listed under the wrong test file, a missing limit for browsers without invoker support, a claim about which browser feature came first that this repository could not back, an intro that still said two steps, and a definition that named one cut-out colour where there are two.
