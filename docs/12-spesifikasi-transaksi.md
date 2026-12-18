# Specification for transactions, the form, and its two screens

Written 18 December 2026. Each requirement points to the test or check that proves it. The visual direction is in [DESIGN.md](../DESIGN.md).

## Scope

This specification covers the `transaksi` and `kategori` tables, adding transactions through a form, the Transactions screen, and the Overview screen. No new dependencies and no JavaScript in the browser.

Out of scope: the email parser, the Review screen, managing categories from the web page (next PR), and the MCP server.

## Testable goal

The owner can add one cash expense from a phone within 30 seconds, and see this month's total expenses within five seconds. Neither has been tested with the owner yet.

## Requirements

### Money and time

| No. | Requirement | Checked by |
|---|---|---|
| TR-01 | The amount is typed as a plain number, with dots as thousands separators, or starting with Rp | WB-90 |
| TR-02 | Commas, fractions, zero, negatives, and numbers above 999,999,999,999 are rejected | WB-91 |
| TR-03 | The amount is shown as `Rp25.000` | WB-92 |
| TR-04 | Date and time are typed in WIB and stored in UTC. Dates that do not exist are rejected | WB-93 |
| TR-05 | A month is counted in WIB, including at the turn of the year | WB-94 |

### Storage

| No. | Requirement | Checked by |
|---|---|---|
| TR-10 | Transactions can be added, read, and listed per time range, newest first | WB-100 |
| TR-11 | The same dedup key is not recorded twice | WB-101 |
| TR-12 | Delete only marks. Deleted items disappear from every list and can be restored | WB-102 |
| TR-13 | The database itself rejects a zero amount, fractional rupiah, an unknown direction, an unknown source, a category that does not exist, and a source email that does not exist | WB-103 |
| TR-14 | The summary adds up per direction and category, without deleted items | WB-104 |
| TR-15 | Transactions survive after the app is stopped and started again | BB-23 |

### Form

| No. | Requirement | Checked by |
|---|---|---|
| TR-20 | The empty form holds today's date and the current time in WIB, with the direction set to expense | WB-112 |
| TR-21 | Every field has a visible label | WB-112 |
| TR-22 | Wrong input is answered with 400, nothing is saved, and what was typed stays | WB-115 |
| TR-23 | Every error message is linked to its field through `aria-describedby`, and the field is marked `aria-invalid`. This also applies to the time and the money direction choice | WB-96, WB-115 |
| TR-24 | The category choice only appears when there is at least one category | WB-112, WB-113 |
| TR-25 | After saving, the browser is redirected to the list for that transaction's month, with a notice | WB-113, BB-21 |
| TR-26 | A transaction can be edited, and its form is filled with the old values | WB-116 |
| TR-27 | A delete can be undone with a button in the notice | WB-117, BB-23 |

### Transactions screen

| No. | Requirement | Checked by |
|---|---|---|
| TR-30 | Grouped per day in WIB with one card per day, with that day's total expenses in its header (Rp0 if none), then the merchant, category, amount, and time of each transaction | WB-113, WB-125 |
| TR-31 | Money direction is carried by a sign and text, not color | WB-113, WB-114 |
| TR-32 | The empty state is one block: the month, what will show up later, and one Add transaction button | WB-110 |
| TR-33 | An invalid month is replaced with the current month | WB-111 |
| TR-34 | There are links to the previous and next month | WB-110 |

### Overview screen

| No. | Requirement | Checked by |
|---|---|---|
| TR-40 | Shows three numbers for that month: expenses as the main number, income, and the net with a sign and text | WB-123, BB-21 |
| TR-41 | Breaks expenses down per category, largest first, with its percentage share. Since 18 December 2026 the bars are replaced by a donut chart and legend, drawn with CSS without JavaScript (KT-30, KT-31 in docs/17) | WB-123 |
| TR-42 | The empty state still shows the three numbers as Rp0, then a block that says why and what to do next | WB-122 |
| TR-43 | A month without expenses does not show an empty table | WB-124 |
| TR-44 | Shows at most the five latest transactions of that month, with a link to the full list | WB-123, WB-125 |

### Security

| No. | Requirement | Checked by |
|---|---|---|
| TR-50 | A form from another site or without Origin is rejected with 403 and does not change data | WB-119, BB-22 |
| TR-51 | Form contents are shown as characters, not tags | WB-120 |
| TR-52 | Form bodies over 20 KB are rejected | WB-121 |
| TR-53 | A transaction ID that does not exist or is invalid is answered with 404 on every route | WB-118 |
| TR-54 | The menu only holds pages that exist | WB-80, BB-24 |

## Browser check results, 18 December 2026

Used a temporary database with transactions labeled `[UJI]`.

| What was tried | Result |
|---|---|
| Transactions screen, form, and Overview at 375 px wide, light theme | No horizontal scrolling. All links, buttons, and fields are 44 px tall or more after the month links were fixed |
| Submitting the form with the amount `12,5`, 1280 px wide, dark theme | Answered with 400, the message "Not saved yet" appears, the amount field is marked wrong, the other fields stay |
| Fixing the amount, then submitting with Enter | Redirected to the list, the notice "Transaction saved." appears |
| Delete with Enter, then Undo with Enter | Disappears from the list, then comes back |

Not checked yet:

- The edit page and Overview in the dark theme.
- 320 and 768 px widths for the three new screens.
- Screen readers and 200% zoom.
- Adding a transaction from a real phone within 30 seconds.
- The Cloudflare path on real Cloudflare. The D1 adapter was rewritten in this PR and has no automated tests. Tried by hand through `wrangler dev`: two migrations applied, the form saved one transaction labeled `[UJI]`, and that transaction showed up in the list and in the Overview.
