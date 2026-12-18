# Spec: notification panel and menu icons

Status: draft, 18 December 2026. Requirements are numbered PN-xx (panel) and IK-xx (icons) so tests can point at them.

## Why

On 18 December 2026 the owner asked for the behaviour of Spendee's web app, with one example: the notification button opens a modal. In the same message the owner asked for the side menu icons to be the same as Spendee's. Until then Wragad had taken only Spendee's flow and layout (docs/16), the notification button was a link to a page, and the menu icons were Wragad's own.

What was seen on app.spendee.com on 18 December 2026, in the owner's own Chrome (nothing was changed or saved there):

| What | How it behaves |
|---|---|
| The bell in the top bar | Opens a panel docked to the right edge. It floats a little off the edge, with rounded corners. The page behind it is dimmed and blurred |
| Closing the panel | The X button, the Escape key, or a click on the dimmed page. Focus goes back to the bell |
| The Add Transaction button | Opens a panel the same way, with the form inside. Not part of this change |
| The side menu icons | Outline icons in one line style. The icon of the open page is solid, and the others are outlines |

Only the behaviour and the kind of pictures are taken. Spendee's icon files are not copied: each icon is drawn in this repository (IK-04).

## Scope

This change turns the notification button into a panel and redraws the menu icons. Everything else about Spendee's behaviour is left for later, one piece at a time: Add transaction in a panel, a search shortcut, and a side menu that folds to icons. "Scheduled" and "Counterparties" are not added to the menu, because Wragad has no such pages (docs/16, a menu item appears only when its page exists).

## How the panel works without JavaScript

The app sends no JavaScript (docs/16, "Not changed"), so the panel is built from what the browser already does:

- The panel is a `<dialog>`. A button opens it with `command="show-modal"` and `commandfor="notices"` (the Invoker Commands API). The browser then puts it on top of the page, makes the page behind it unreachable, keeps focus inside it, closes it on Escape, and returns focus to the button.
- The Close button is a `<form method="dialog">`: a submit button that closes the dialog it sits in. It is the only extra control, and it has the first focus.
- The click on the dimmed page is `closedby="any"` on the dialog, which makes the browser close a modal dialog when the click lands outside it. Nothing of ours listens for that click.
- The invoker attributes are Baseline 2025, which MDN defines as working in the current versions of the major browsers. MDN lists `closedby` as limited availability, so fewer browsers have it, and a browser can have the first and not the second. There the panel still opens and closes with the Close button and Escape, and only the click on the dimmed page does nothing. A browser older than the invoker attributes shows the bell and the menu item but they do nothing, and `/notifications` still opens when typed. Nothing else in the app needs a browser that new.
- A first plan was an invisible button behind the panel, closing it by the same form trick, to cover browsers without `closedby`. It was dropped: the linter refuses a focusable element hidden from screen readers, and the alternative is a second button called "Close" that screen readers would announce twice.

## Requirements

### Panel

| ID | Requirement | Checked by |
|---|---|---|
| PN-01 | Every page that has the menu carries one `<dialog>` named Notifications, closed when the page loads. Two buttons open it: the bell in the top bar below 60rem, and the Notifications item in the side menu from 60rem. Both are `<button>` elements with `command="show-modal"` and `commandfor` pointing at the dialog. Neither is a link any more | WB-281 |
| PN-02 | The dialog is modal: the page behind cannot be reached, and focus stays inside. It closes with the Close button, with Escape, or with a click on the dimmed page (`closedby="any"`; where a browser lacks that attribute, the first two still work). Focus returns to the button that opened it. No JavaScript | WB-281 (the markup), tried by hand (the behaviour) |
| PN-03 | It holds the same list as `/notifications`: each notification's text, the link to where it is handled, and a Dismiss button. With nothing to show it says "Nothing needs your attention" and what would show up. When the page did not count them (the error pages have no database access, or the count failed) it says "Notifications are not available on this page" and where to go next, instead of claiming there is nothing | WB-282, BB-50 |
| PN-04 | The count on the bell and on the menu item stays, with its hidden text ("1 new") | WB-235, BB-50 |
| PN-05 | Dismissing from the panel returns to the page the owner was on, with its query. Only a path that starts with a single `/` is accepted, the same rule as the theme switch (LN-43). A form without a destination (the one the page `/notifications` had before this change) returns to `/notifications`. A page that is the answer to a POST (a form that failed) has no address that can be opened again, so its Dismiss, and its Light and Dark buttons, return to the Overview | WB-283, WB-285 |
| PN-06 | `/notifications` stays as a page with the same list (NT-21), for a bookmark and for a browser too old for PN-01. No menu points to it any more | WB-235, WB-283 |
| PN-07 | The panel has no animation: it appears at once (MOTION 1 in DESIGN.md). Below 34rem it covers the screen. From 34rem it is 26rem wide, docked to the right, with the page dimmed and blurred behind it | tried by hand |
| PN-08 | The Close button is at least 44 x 44 px, named "Close notifications", and has the first focus when the panel opens. The page behind does not scroll while the panel is open | WB-281 (name, first focus), tried by hand (size, scroll) |
| PN-09 | The bell, the Notifications menu item, and the Close button show the same pressed feedback as links and the main button (70% opacity while pressed). The menu item was a link before and had it from `a:active`, so turning it into a button must not remove it | WB-281 |

### Icons

| ID | Requirement | Checked by |
|---|---|---|
| IK-01 | The four pages that exist in both apps get the same pictures as Spendee: Overview a house, Transactions a card with a bulleted list, Accounts a card with a stripe, Budgets three bars. The other pages keep their pictures (Review a ticked box, Notifications a bell, Inbox an envelope, Senders a funnel, Settings sliders) | WB-284 |
| IK-02 | One line style for every icon: 24 x 24 grid, 2 px stroke, round caps and joins (it was 1.75 px) | WB-284 |
| IK-03 | The icon of the open page is solid: shapes marked as filling take the text colour, and details marked as knock-outs take the colour of the item's background. Pages that are not open stay outlines. The bold label and `aria-current` stay, so the open page is still not carried by the icon alone | WB-284, tried by hand |
| IK-04 | Every icon is drawn in this repository. None is copied from Spendee's files | review |
| IK-05 | Icons stay decoration: hidden from screen readers and always next to a text label, except the bell and the Close button, which carry a hidden name | WB-281, WB-284 |

## Not changed

- No client JavaScript. Every control is a link, a form, or a button whose job the browser does.
- Colours, type, card shape, and the cash-book motif (DESIGN.md). The panel uses existing tokens only (`--bg`, `--surface`, `--fg`, `--garis`, `--bayang`), so no new contrast pair was added. The dimmed backdrop is the one new colour, and it only darkens what is behind the panel.
- The list itself, its wording, and when a notification appears or returns (docs/19, NT-01 to NT-11).

## Tried by hand

18 December 2026, on a throwaway copy of the app with a scratch database and made-up data marked `[UJI]`. The browser was Chrome 156 inside the Claude desktop app, the only one tried. It reports `commandForElement` on buttons and `closedBy` on dialogs, so both attributes are supported there.

| Check | Result |
|---|---|
| Menu item opens the panel (1024 px wide, side menu showing) | Opens as a modal (`:modal` is true). Focus is on the Close button. The panel is 416 px (26rem) wide, 12 px from the top, right, and bottom edges, with the page dimmed and blurred behind it. The page cannot scroll |
| Escape | Closes. Focus returns to the Notifications button in the menu, with the focus ring showing, and the scroll lock is released |
| Click on the dimmed page | Closes. Focus returns to the same button |
| Close (X) button | Closes |
| Dismiss inside the panel | The page reloads at the same address (`/accounts`), the count is gone, and the panel, closed after the reload, shows "Nothing needs your attention" when opened again. This is the limit listed under "Not built" |
| Keyboard only | Focus the menu button, Enter opens the panel. Tab goes Close, Open Budgets, Dismiss, then back to Close, and never leaves the panel. Escape closes it |
| Phone width, 375 x 812 | The bell is a button of 44 x 44 px with its count. The panel covers the whole screen. Close is 44 x 44, Dismiss 93 x 44, and the Open Budgets link 104 x 44. The page is 375 px wide, so there is no sideways scroll |
| Light and Dark | Both checked, for the panel and for the icons. The solid-icon pairs measure 17.21 (Light, tab bar), 15.79 (Light, side menu), 15.18 (Dark, tab bar), and 13.67 (Dark, side menu) to 1 |
| Error page | On the 404 page the panel says "Notifications are not available on this page" |
| Blur | Only the backdrop has `backdrop-filter`. No element does |
| Solid icons | Seen for Accounts in the side menu (Dark), Budgets in the side menu (Light), and Transactions in the tab bar (Light): the shape fills and the details inside are cut out |
| Dismiss from a form that failed | On `/settings/name` after saving a 61-character name (HTTP 400), the panel opened from the side menu and Dismiss landed on the Overview (HTTP 200), with the count gone from the bell (PN-05) |
| Console and server log | After that flow: no script, CSP, or server errors. The console held the 400 of the form made to fail on purpose, a 404 from an earlier check of a page that does not exist, and one info line about autofocus (the Close button is the only `autofocus` in the app) |

Not tried: Safari, Firefox, a Chrome older than the invoker attributes, a screen reader, a real phone, and opening by touch (the emulated phone sends mouse clicks). Section 3 of `20-spec-pengujian.md` says how the tests were checked.

## Decisions along the way

- **Light dismiss.** A first version closed the panel on a click outside with an invisible button behind it. The linter refused it (a focusable element hidden from screen readers), and a named button would be announced twice. `closedby="any"` does the same job in the browser, with the gap described above.
- **Wording on error pages.** "Could not be loaded" read like a fault on a plain 404, where the page never tried. It now says the notifications are not available on that page, and where to go.
- **Pages that answer a POST.** A form that fails validation is shown as the answer to a POST, at an address that may have no GET route (`/settings/name`). Using that address as the way back ended on "Page not found", for Dismiss and for the Light and Dark buttons. Such pages now go back to the Overview (PN-05, WB-285). The review bot found it after the first push.
- **Tests read `<main>` only.** The panel is on every page, so a match on the whole page for "Nothing needs your attention" passes from the panel alone, even if the page's own list is broken. WB-235 and BB-44 now read `<main>` and the dialog separately.

## Not built in this change

- Add transaction in a panel. It needs the form on every page or a page loaded inside the panel, and both change how forms are rendered. It is the next candidate.
- The panel staying open after Dismiss. A form post reloads the page, so the panel closes and the next Dismiss needs the bell again. Keeping it open would need JavaScript.
- A slide-in animation, because the motion dial is 1.
- Menu items for "Scheduled" and "Counterparties".
