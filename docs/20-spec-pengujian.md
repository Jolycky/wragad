# Testing: white box and black box

How Wragad is tested on purpose, and what each technique found. The list of every case is in `08-kasus-uji.md`. This file explains the method and keeps the evidence.

Testing was added in two steps. The first step is white box (section 1). The second step is black box (section 2).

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

**Before and after (18 December 2026):**

| | Lines | Branches |
|---|---|---|
| Before | 98.2% | 92.0% |
| After | 99.0% | 96.5% |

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
| `src/node.ts` startup (32% of branches) | Runs only when the real server starts. Black box tests start it, but a separate process is not counted in the coverage number. Section 2 tests it. |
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

## 2. Black box

Black box testing is added in the second pull request and will be written up here.
