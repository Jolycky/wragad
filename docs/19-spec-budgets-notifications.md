# Spec: Budgets and notifications

Status: draft, 18 December 2026. Requirements are numbered AG-xx (budgets) and NT-xx (notifications).

## Why

The owner chose budgets and in-app notifications from Spendee's flow on 18 December 2026. Budgets were on the "What we deliberately do not build" list in `01-rancangan.md`; that list is updated in the same change, with the reason in the owner's journal.

## Budgets

A budget is a monthly limit for one category. The same amount applies to every month until it is changed. What counts as spent: confirmed expenses in that category within the WIB month, the same rule as the Overview. Transactions waiting in Review and deleted ones are left out.

### Data

| ID | Requirement |
|---|---|
| AG-01 | Migration `0007` adds a table `anggaran` with `id`, `kategori_id` (unique, points to `kategori`), `jumlah` (whole rupiah above zero), and `dibuat_pada` |
| AG-02 | Spending against a budget is counted when the page is read, never stored |

### Pages

| ID | Requirement |
|---|---|
| AG-10 | `/budgets` shows one month, this month by default, with the same month links as Transactions (`?month=`). A focal card "Left to spend" holds the total of all budgets minus what was spent against them. A negative total says "Over by" in words |
| AG-11 | Each budget shows the category chip and name, "Rp spent of Rp limit", a bar of the share used, and one line of status: how much is left, or how much it went over. For the current month it also says roughly how much is left per day for the remaining days, rounded down to whole rupiah |
| AG-12 | The bar never carries meaning alone: the status line says the same in words. At 100% and above the bar and the status line use the accent colour, because an exceeded budget asks for your attention |
| AG-13 | `/budgets/new` picks a category without a budget yet and a monthly limit. `/budgets/:id` changes the limit and has a "Remove budget" button. Wrong input is rejected with the message next to its field |
| AG-14 | Empty states: no categories yet (points to Settings to add one), and no budgets yet (offers "Add budget"). When every category has a budget, "Add budget" is not offered |

## Notifications

Notifications are a list inside the app with a count in the menu. Nothing is pushed to the phone or sent by email: that would need JavaScript or an outside service. Every notification is counted from the current state when a page is read, so there is no notification table.

### What creates one

| ID | Requirement |
|---|---|
| NT-01 | A budget this month reaching 75%, 90%, or 100% of its limit. Only the highest level reached is shown |
| NT-02 | Transactions waiting in Review, with their number |
| NT-03 | Emails that failed to be read, with their number |
| NT-04 | Each notification links to the page where you act on it: Budgets or Review |

### Dismissing

| ID | Requirement |
|---|---|
| NT-10 | Each notification has a "Dismiss" button (a form POST, so it works without JavaScript) |
| NT-11 | A dismissed notification returns only when it gets worse: a budget reaching a higher level, more transactions waiting in Review, or more failed emails than when it was dismissed. Dismissed entries are kept in `pengaturan` under the key `notifikasi_tutup` as JSON, and entries whose notification no longer exists are dropped on the next dismiss |

### Placement

| ID | Requirement |
|---|---|
| NT-20 | The side menu has "Notifications" after Review, with the number not dismissed. On phones the top bar has a bell with the same number, at least 44 px, named "Notifications" for screen readers. Since docs/22 both are buttons that open the Notifications panel, not links |
| NT-21 | `/notifications` lists them, newest kind first: budgets, then Review, then failed emails. Empty state: "Nothing needs your attention", with one line saying what would show up here. Since docs/22 the panel shows the same list on every page that counted notifications (an error page did not, and says so), and this page stays for a saved address |
| NT-22 | Budgets sits in the side menu after Accounts, and on phones it is listed on More |

## Not built in this change

- Push notifications, email notifications, and a notification history.
- Budgets for income, for all spending together, or with rollover from one month to the next.
- A notification for a failed mailbox pull: the result of a pull is not stored yet.
