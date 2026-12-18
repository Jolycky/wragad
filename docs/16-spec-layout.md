# Spec: layout, navigation, and the Overview home

Status: draft, 18 December 2026. Requirements are numbered LN-xx so tests can point at them.

## Why

On 18 December 2026 the owner asked for the flow and layout of Spendee's web app, keeping Wragad's own colours and type, with a left menu on wide screens and tabs at the bottom on phones. The app page of Spendee needs a login, so the reference is Spendee's public help pages, read the same day:

- The computer layout has a menu on the left with Home, Transactions, Accounts, Budgets, and Scheduled, with profile and settings at the bottom of that menu.
- On a phone or a narrow window the app uses tabs at the bottom, with settings under More.
- The overview shows income and expenses with charts and a breakdown by category, and has a period selector.

What the help pages do not say (field order of the add form, chart types, how the list is grouped) is decided here from Wragad's own rules, not guessed from Spendee.

At first only the flow and layout were taken. Later the same day the owner asked for Spendee's behaviour and menu icons as well (docs/22). Still not used: Spendee's name, logo, colours, and icon files.

## Scope

This change moves the navigation and turns the home page into the Overview. Category icons and the donut chart come in the next change, Accounts and Budgets after that. A menu item appears only when its page exists. All of these were built on 18 December 2026: docs/17, docs/18, and docs/19.

## Requirements

### Routes

| ID | Requirement |
|---|---|
| LN-01 | `/` shows the Overview for the current month. `/overview` redirects to `/`, keeping the `month` parameter (the only one the Overview reads) |
| LN-02 | The inbox moves from `/` to `/inbox` |
| LN-03 | `/more` lists the pages that do not fit in the phone tab bar: Accounts (since docs/18), Budgets (since docs/19), Inbox, Senders, Settings, each with one line saying what it is for |

### Wide screens (60rem and up)

| ID | Requirement |
|---|---|
| LN-10 | A menu on the left, 15rem wide, the full height of the window, on `--bg` with a `--garis` edge. The page content sits on the canvas to its right |
| LN-11 | Top of the menu: the name Wragad as text, then an outlined button "Add transaction". Outlined, not ink, because each page keeps one ink button for its own main action |
| LN-12 | Main group, in this order: Overview, Transactions, Accounts, Budgets, Review, Notifications. Accounts joined on 18 December 2026 (docs/18), Budgets and Notifications the same day (docs/19). Secondary group pinned to the bottom of the menu: Inbox, Senders, Settings. Notifications is a button that opens the panel, not a link (docs/22) |
| LN-13 | The open page is marked with `aria-current="page"`, weight 600, and a `--surface` background. Not by colour alone |
| LN-14 | Review shows a count when transactions wait for review or emails could not be read. The count uses the accent, because it needs the owner's action, and has visually hidden text ("3 waiting") |

### Narrow screens (below 60rem)

| ID | Requirement |
|---|---|
| LN-20 | A slim top bar with the name Wragad and, since docs/19, the Notifications bell, which is a button that opens the panel (docs/22). No menu row. The bar leaves room for the phone's top safe area |
| LN-21 | A tab bar fixed to the bottom with five items: Overview, Transactions, Add, Review, More. Every item has an icon and a visible label |
| LN-22 | Each tab is at least 44 px tall and the bar respects the phone's bottom safe area |
| LN-23 | The page reserves the bar's height at the bottom, so the last row and the last button are never hidden |
| LN-24 | The Review tab shows the same count as LN-14 |
| LN-25 | More is marked as open on `/more`, `/accounts` (since docs/18), `/budgets` (since docs/19), `/inbox`, `/sources`, and `/settings` and their sub-pages |

### Overview

| ID | Requirement |
|---|---|
| LN-30 | Heading "Overview" and the month, with links to the previous and next month. Only valid months that have already come are linked: no next link on the current month, no link before January 2000 |
| LN-31 | The focal point is the Expenses card (ink background, the largest number on the page). Income and Cash flow sit next to it as plain cards |
| LN-32 | A card "Spending by category". It held the existing bars at first; since the next change it holds the donut chart (docs/17-spec-categories.md) |
| LN-33 | A card "Latest transactions" with the five newest confirmed transactions of that month and a link "See all transactions" to that month's list |
| LN-34 | When transactions wait for review, a notice links to Review, as today |
| LN-35 | Empty month: one empty-state block that says no transactions are recorded for the month and offers "Add transaction" |

### Theme switch (added 18 December 2026)

| No. | Rule | Checked by |
|---|---|---|
| LN-40 | A Light and Dark switch sits in the top bar on a phone (icons only) and at the bottom of the side menu (icon and word). Both are forms that post to `/theme`, with no JavaScript | WB-271, BB-48 |
| LN-41 | The choice is the `theme` cookie (one year, HttpOnly, SameSite Lax). The page carries it as `data-theme` on `<html>`. A value other than `light` or `dark` is ignored | WB-271, BB-48 |
| LN-42 | Without a choice the app follows the device, and the button for that mode already looks pressed | WB-271 (no `data-theme`, no `aria-pressed`), seen in the browser |
| LN-43 | After posting, the owner returns to the page they were on, with its query (for example the month). Only a path that starts with a single `/` is accepted; anything else goes to the Overview. A page that is the answer to a POST (a form that failed) has no address that can be opened again, so it also goes to the Overview (docs/22, PN-05) | WB-271, WB-285 |
| LN-44 | A form from another site cannot change the theme | WB-271, BB-48 |
| LN-45 | The dark values are written once and used for both the Dark button and a dark device that has not chosen | WB-272 |
| LN-46 | Each button is named "Light mode" or "Dark mode" and, after a choice is saved, the one in use has `aria-pressed` (before a choice neither has it, and only CSS shows which mode the device uses). Both were measured at 44 x 44 px at 375 px wide, with no horizontal overflow | WB-271 (names and pressed state), measured in the browser (size) |

### Not changed

- No client JavaScript. Every control is a link, a form (the theme switch included), or a button whose job the browser does (the two that open the Notifications panel, docs/22). In a browser without invoker support those two buttons do nothing, and `/notifications` is then reachable only by its address.
- Colours, type, card shape, and the cash-book motif stay as DESIGN.md describes.

## Not built in this change

- Accounts, Budgets, notifications, category icons, the donut chart. (Not in this change; each was built later the same day, see docs/17 to docs/19.)
- A period selector with week, year, or custom ranges. The Overview keeps month steps.
- Remembering the last opened page.
