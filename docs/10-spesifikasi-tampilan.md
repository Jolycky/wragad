# Basic UI specification

This document was written before the code, on 18 December 2026. Each requirement has a number, and each number has a way to check it. The work counts as done when all requirements pass.

The visual direction is in [DESIGN.md](../DESIGN.md). This document only holds what must be correct.

## Scope

This specification is the historical baseline for the original two-page interface. Its scope and check results describe that time. Since then, also on 18 December 2026, the menu grew to six pages (checked by WB-80 and BB-24) and pages use `lang="en"`. Rows TP-02 and TP-04 below are updated to that current state.

The two existing pages (email list, email detail) and the message pages (404, 500). No new screens, no new routes, no schema changes, no new dependencies. Everything stays in `src/web.tsx`.

## Testable goal

The owner can tell within five seconds, on a phone, whether there is an email that needs attention today.

- Main measure: a five-second test on the list page. Not run yet, because it needs the owner.
- Must not get worse: no horizontal scrolling at 320 px wide, AA contrast, the whole flow works with a keyboard.

## Requirements

### Page frame

| No. | Requirement | Checked by |
|---|---|---|
| TP-01 | The name in the page header is "Wragad", as text | WB-80 |
| TP-02 | The navigation only holds pages that exist: "Review", "Inbox", "Transactions", "Overview", "Senders", "Settings" | WB-80, BB-24 |
| TP-03 | There is a "Skip to content" link as the first focusable element | WB-80, keyboard |
| TP-04 | The document has `lang="en"`, one `h1`, `header`, `nav`, `main`, `footer` | WB-80 |
| TP-05 | The draft note is in the page footer, not above the title | WB-80 |

### Email list

| No. | Requirement | Checked by |
|---|---|---|
| TP-10 | Emails are grouped per day in WIB, and each group has a date heading | WB-81 |
| TP-11 | An email received at 17.30 UTC goes into the next day's group in WIB | WB-81 |
| TP-12 | Each row shows the subject, sender, time, and a status badge | WB-82 |
| TP-13 | Status is written for humans: `baru` becomes "Waiting to be read" | WB-82 |
| TP-14 | Only the `gagal` status uses the accent badge | WB-83 |
| TP-15 | An unknown status is shown as is, not hidden | WB-83 |
| TP-16 | Above the list there is one sentence: how many emails are shown and when the last one arrived | WB-82 |
| TP-17 | The empty state says why it is empty and what to do next | WB-31 |

### Email detail

| No. | Requirement | Checked by |
|---|---|---|
| TP-20 | At the top: subject, status badge, sender, time received | WB-84 |
| TP-21 | Message-ID, sender from the server, and body size are inside a collapsed "Technical details" | WB-84 |
| TP-22 | The three body states remain: has text, no text version, not saved because too large | WB-34 (has text), WB-35 (the other two) |

### Message pages

| No. | Requirement | Checked by |
|---|---|---|
| TP-30 | The 500 page uses the accent badge "Needs action". The 404 page does not | WB-85 |
| TP-31 | The title and first sentence of the 404 and 500 pages do not change | WB-37, WB-38, WB-60, WB-61. The next-step sentence has no test |

### Security and data

| No. | Requirement | Checked by |
|---|---|---|
| TP-40 | No JavaScript, fonts, or images from outside. The CSP is not loosened | WB-52 for the CSP, WB-86 for page contents |
| TP-41 | Email contents are still escaped | WB-36 |
| TP-42 | No made-up numbers, names, or transactions in the UI | Code review |

### Checked by hand in the browser

| No. | Requirement |
|---|---|
| TP-50 | No horizontal scrolling at 320, 375, 768, and 1280 px wide |
| TP-51 | Light and dark themes are both intact |
| TP-52 | Tab goes through all links in display order, and focus is always visible |
| TP-53 | Every color pair used is in the DESIGN.md contrast table and passes |
| TP-54 | Touch targets are at least 44 x 44 px |

## Not done

- Loading state. Pages are rendered on the server, so what reaches the browser already has content or is already an error message.
- Theme switch button.
- The Review, Transactions, Overview, and Senders screens. That is phase 3.

## Check results, 18 December 2026

Automated tests at the time: 75 of 75 passed, including WB-80 to WB-85.

The browser check used a temporary database with four emails labeled `[UJI]`, one for each status.

| No. | Result | Evidence |
|---|---|---|
| TP-50 | Pass | Content width equals screen width at 320, 375, and 768 px. At 1280 px there is no horizontal scrolling |
| TP-51 | Pass | The list was viewed in light (375, 768, 1280 px) and dark (320 px). The detail page was viewed in dark |
| TP-52 | Pass | Tab order: Skip to content, Inbox, then each email from the top. The focus ring is visible. Enter opens `/email/1` |
| TP-53 | Pass | Every color in `src/web.tsx` comes from the table in DESIGN.md |
| TP-54 | Pass | All links and both collapsible sections are 44 px tall or more |

Not checked yet:

- The 500 page in the browser. Only checked through test WB-85.
- The empty state in the browser. Only checked through test WB-31.
- The detail page in the light theme.
- 200% text zoom.
- Screen readers.
- The five-second test, which needs the owner.
