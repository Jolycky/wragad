# Design guidelines

Two parts: system design (code) and interface design. Each principle is written as a rule you can check in this project, not as theory.

## A. System design

### SOLID, applied here

| Principle | What it means in the tracker | Sign it is broken |
|---|---|---|
| **S**ingle responsibility | Four modules, one job each: `ingest` (receive and store raw), `parsers` (extract), `db` (queries), `web` (display). | A parser writes to the database. A web page parses email. |
| **O**pen-closed | Adding a bank = adding one parser file and one line in the list. The ingest flow is not touched. | There is an `if (bank === 'bca')` outside the `parsers` folder. |
| **L**iskov substitution | Every parser has the same shape: take an email, return a transaction or `null`. No parser throws a special error or needs special handling. | The caller has to know which parser is running. |
| **I**nterface segregation | A parser only receives what it needs (`pengirim`, `subjek`, `isi`), not the whole request object. | A parser test needs a database or a fake request. |
| **D**ependency inversion | `ingest` depends on "something that can parse" and "something that can store", passed in as arguments. | The ingest test cannot run without a real D1. |

### Limits on SOLID, to avoid overengineering

SOLID is applied where things will actually change. In this project there is only one such place: the parsers. Outside of that:

- No dependency injection container. Pass things as function arguments.
- No interface for something that has only one implementation.
- No "repository" layer per table. One `db.ts` file holds the query functions.
- Three similar lines are better than a guessed abstraction. Create an abstraction when the same pattern shows up for the third time.

### Other guidelines beyond SOLID

1. **Store raw before processing.** The original email is the source of truth. Everything else can be rebuilt from it.
2. **Idempotent at the entrance.** The same email coming in twice still results in one row.
3. **Fail visibly.** An email that cannot be parsed shows up on the Review screen with its reason. No empty `catch`.
4. **Money as integers, time in UTC.** See the data model section of the design doc.
5. **Least possible access.** The app never holds a Gmail password or token. It only receives the email you forward.
6. **Configuration outside the code.** Secrets go through `wrangler secret`, not git.
7. **Test where it is fragile.** Every parser has tests with real email fixtures. At first, trying the web pages by hand is enough.
8. **One decision, one note.** Every architecture decision is written in `jurnal.md` with its reason.
9. **Explainable without opening the code.** If you cannot explain the flow of a feature in three sentences, the feature is too complicated.

### Proposed folder structure

```
src/
  index.ts          entry point: fetch and email handlers
  ingest.ts         store raw, call the parser, store the transaction
  parsers/
    index.ts        list of parsers
    bca.ts          one file per bank
  db.ts             all queries
  web/              pages
migrations/         numbered SQL schema
test/
  fixtures/         sample emails that have been anonymized
docs/               these documents
```

## B. Interface design

### Design direction

Note, 18 December 2026: the direction is now written in `DESIGN.md`, with draft status until the owner approves it. The proposal and questions below are kept as a record of where it came from.

Antislop rule R-37 forbids building UI without a direction. Until `DESIGN.md` is approved, all UI that gets built has draft status.

My proposal as a starting point, you can reject it:

> Read as: a personal app for one person who opens it briefly every day on the phone, calm and information-dense in style, dial ENERGY 1 / RHYTHM 2 / MOTION 1.

Questions that had to be answered at the time. All of them are now answered in `DESIGN.md`:

- Three adjectives for how the app feels (example: calm, honest, fast).
- One accent color and the reason for it. This color is only used for one thing: what needs your action.
- A typeface and the reason for it. A system font is valid if the reason is "numbers must read quickly and the app must be light".
- Light, dark, or both with a toggle.
- Logo: none yet. Until there is one, use the project name as text (R-23).

### Gestalt principles, applied here

| Principle | How it is applied |
|---|---|
| Proximity | Transactions on the same day sit close together, with wider space between days. Space does the grouping, not lines. |
| Similarity | All money amounts have the same style: right-aligned, tabular figures. Expenses and income are told apart by sign and label, not by color alone. |
| Common region | A box or background only for things that really are one group, for example one transaction being edited. Not cards everywhere. |
| Figure-ground | One thing stands out per screen. On the Review screen: the transaction being reviewed. |
| Continuity | Money amounts line up in one straight column so the eye can move down and compare. |
| Closure and Prägnanz | The simplest shape that is enough. A list does not need lines on all four sides. |
| Hierarchy (not classic Gestalt, but its companion) | Reading order: amount, merchant, then metadata. |

### Human Interface Guidelines, the parts relevant to the web

The HIG is written for Apple platforms, but some of its principles apply generally. It is used as a reference for behavior, not to imitate the iOS look (R-30 forbids cloning other products).

- **Clarity.** Text is readable at every size, icons have labels, function matters more than decoration.
- **Deference.** The interface gives way to the content. The content is numbers and merchant names.
- **Feedback.** Every action gets a response. Confirming a transaction visibly changes it right away, a failed save says it failed.
- **Touch targets at least 44 x 44.** Same as R-03.
- **Destructive actions can be undone.** Deleting a transaction gives you a chance to undo.
- **Consistent.** The same control looks and behaves the same on every screen.
- **Respect the user's settings.** Text size, dark mode, and reduce motion follow the system.

### Antislop rules most often hit in an app like this

| Rule | What it means here |
|---|---|
| R-17, R-38 | No sample numbers that look real. An empty screen shows an empty state, not a made-up "Rp 4.250.000". |
| R-27 | Every screen has empty, loading, and failed states, with the cause and the next step. |
| R-25 | Every text color pair is checked with the contrast checker from `antislop-human`, not estimated. |
| R-32, R-39 | The whole review flow can be done with the keyboard. Actions use `<button>`, navigation uses `<a href>`. |
| R-03 | Designed for the phone first. No horizontal scrolling. |
| R-26, R-24 | No buttons or menus for features that do not exist yet. |
| R-02, R-16, R-15 | Interface text without em dashes, without promotional words, buttons name their action ("Confirm", "Re-parse"). |
| "Default dashboard shell" | Not sidebar + four stat cards + chart + table. Screens are built from the user's decisions (see section 5 of the design doc). |
| R-35 | Before it is declared done, the app is run and every control is clicked. The results are written down. |

### Interface text style

- Plain English (Indonesian until 18 December 2026), short sentences, a clear subject: "Couldn't read the email from BCA", not "An error occurred".
- Error messages say what failed and what can be done.
- Capital letters only at the start of a sentence and for proper names.
- No emoji in the interface.

### Which skill to use when

| When | Skill |
|---|---|
| Always, for any UI work | `antislop:antislop` |
| Creating or changing the look | `antislop:antislop-ui` |
| Layout from phone to desktop | `antislop:antislop-layoutmobile` |
| Contrast, keyboard, focus, states | `antislop:antislop-human` |
| Writing interface text, README, error messages | `antislop:antislop-copywriting` |
| Tidying code comments | `antislop:antislop-code` |

`CLAUDE.md` at the project root already contains these rules, so Claude loads them by itself in every session.
