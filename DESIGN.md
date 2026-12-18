# Wragad design direction

Status: draft. Put together on 18 December 2026 from the owner's choices, not yet reviewed by the owner since it became the interface. While this status is draft, the app's page footer says "Draft design."

## Reads as

A personal work app for one developer who opens it briefly every day, light and spacious in style, with tidy lists.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

ENERGY was raised from 1 to 2 on 18 December 2026. The owner judged the first interface too flat.

| Dial | Value | What it means here |
|---|---|---|
| ENERGY | 2 | Still calm, but with depth: content stands on a canvas, and each screen has one clear focal point that is the heaviest. |
| RHYTHM | 2 | Lists and details have different arrangements, but use the same spacing and type. |
| MOTION | 1 | Only changes on touch or focus. No animation. |

## Three adjectives

Calm, honest, fast.

- **Calm**: a warm neutral background, one accent colour that appears rarely.
- **Honest**: no example numbers, no menu items for screens that do not exist yet, statuses written as they are.
- **Fast**: the answer to "is there anything I need to look at?" can be read in five seconds on a phone.

## Colour

All ratios are measured with `contrast-check.py` from the antislop-human skill, not estimated.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--kanvas` | `#f3f1ec` | `#0f0e0d` | Page background, the rearmost layer |
| `--bg` | `#ffffff` | `#161513` | Card, side menu, top bar, and tab bar background, the front layer |
| `--surface` | `#f6f5f2` | `#211f1c` | Card headers, the email body box, neutral badges, highlighted rows |
| `--fg` | `#1c1b19` | `#eceae5` | Main text, links inside content, the open menu item, focus ring |
| `--muted` | `#5c5a55` | `#a9a59c` | Supporting text, and menu items that are not open |
| `--garis` | `#e3e0d9` | `#33302c` | Divider lines. Decorative, carries no meaning |
| `--batas` | `#85827a` | `#8c887f` | Edges of badges and boxes. Carries meaning, so at least 3:1 |
| `--aksen` | `#8a3c06` | `#f5b783` | Text of the "needs action" badge |
| `--aksen-latar` | `#fdebd9` | `#3a2312` | Background of the "needs action" badge |
| `--aksen-batas` | `#b4530b` | `#d98a47` | Edge of the "needs action" badge |

| Pair | Light | Dark | Minimum |
|---|---|---|---|
| `--fg` on `--bg` | 17.21 | 15.18 | 4.5 |
| `--fg` on `--surface` | 15.79 | 13.67 | 4.5 |
| `--fg` on `--kanvas` | 15.25 | 16.04 | 4.5 |
| `--bg` on `--fg` (main number card) | 17.21 | 15.18 | 4.5 |
| `--muted` on `--bg` | 6.89 | 7.43 | 4.5 |
| `--muted` on `--surface` | 6.32 | 6.69 | 4.5 |
| `--muted` on `--kanvas` | 6.10 | 7.85 | 4.5 |
| `--aksen` on `--aksen-latar` | 6.62 | 8.39 | 4.5 |
| `--batas` on `--bg` | 3.84 | 5.16 | 3 |
| `--batas` on `--surface` | 3.52 | 4.65 | 3 |
| `--batas` on `--kanvas` | 3.40 | 5.46 | 3 |
| `--aksen-batas` on `--aksen-latar` | 4.32 | 5.37 | 3 |

**Accent: dark orange.** Used for one thing only: what needs the owner's action. Right now that means emails with the failed status, failed Gmail pulls, AI reading that stopped, and the 500 error page. Orange reads as "pay attention to this" without feeling like an alarm. Links and focus deliberately do not use it, so that when the accent appears, it means something.

The neutrals lean warm, not pure grey, so a white page does not feel like an empty form.

## Type

System font (`system-ui`). Two reasons: the app's security policy (CSP) forbids external fonts, and numbers must be readable quickly without waiting for a font file. Times and date headings use tabular figures so they line up vertically.

| Role | Size | Weight |
|---|---|---|
| Page title | `clamp(1.5rem, 1.25rem + 1.2vw, 2rem)` | 700 |
| Day group heading | 0.875rem | 600 |
| Main text | 1rem | 400, email subject 600 |
| Supporting text and badges | 0.875rem | 400, badges 600 |

Capital letters only at the start of a sentence and in proper names. No all-caps labels with wide letter spacing.

## Shape and spacing

- **6 px corners** for badges, buttons, and inputs. **10 px corners** for cards, because cards wrap things with 6 px corners and the outer corner needs to be larger so the curves run parallel. List rows have no corners. This 10 px value is new and has not been chosen by the owner.
- **Spacing between parts** comes from one scale: 0.25 / 0.5 / 0.75 / 1 / 1.5 / 2.5 rem. Tight inside a card, 1 rem between cards. Before there were cards, the spacing between days was 2.5 rem, because that spacing was the only separator. Now the card edges do the separating. Outside that scale there are only three values, each with a reason: 0.125 rem for badge padding, 0.625 rem so the toggle is 44 px tall, and 2 rem above section headings.
- **Two surface layers.** Canvas at the back, cards in front. Cards have a `--bg` background, a `--garis` edge line, and one thin shadow. In the dark theme the shadow is not visible, so what separates the layers is the difference in background lightness and the edge line.
- **Shadows only for things that stand on the canvas:** cards, the primary button, and notices. Empty blocks deliberately have no shadow and no background, so they read as a place that has not been filled yet.
- **Padding inside cards** is 1 rem on the left and right, the same for headers, list rows, and content, so the card title lines up with its content.
- **Scrollable menus** on narrow screens have no scrollbar. The cue is a thin shadow at the edge that still has content.
- **Card headers** have a `--surface` background: the group title on the left, that group's summary on the right (number of emails, or that day's expenses).
- **No decorative gradients.** The one gradient is the donut chart's `conic-gradient`, which draws data, not decoration.

## Identity motif: cash-book sheet

Each day is one sheet: a card with a header holding the date on the left and that day's total on the right, then its rows separated by thin lines. Times and amounts of money stand in the right column with tabular figures. The same motif is used in Inbox and in Transactions.

## Focal point

Each screen has one heaviest element, and only one.

- **Overview:** the Expenses card. Its background is `--fg` (the ink colour), and its number is the largest on the page. Income and Cash flow stand next to it in regular cards with smaller numbers.
- **Transactions and Inbox:** the page title, then the latest day sheet.
- **Forms:** the form card, with one primary button at the bottom.
- **Empty screens:** the empty block and its button.

The ink colour as a background is only used for the main number card and the primary button. The orange accent is still only for what needs action.

## Breakdown by category

Since 18 December 2026 a donut chart with a legend, replacing the bars. The rules and the colour check are in `docs/17-spec-categories.md`.

- **Colours:** seven category hues in a fixed order (blue, teal, yellow, pink, green, violet, red), tokens `--k1` to `--k7`, with their own steps for the dark theme. Orange is left out because it means "needs your action". With seven colours they repeat from the eighth category on; then the icon and the legend name tell categories apart. In the light theme teal, yellow, and pink are under 3:1 against white, so the chart never stands alone: the legend writes every name, amount, and share.
- **Donut:** one segment per category in its colour, a thin gap of the card colour between segments, grey for expenses without a category. It is hidden from screen readers because the legend says the same in text.
- **Category chip:** the category icon in ink on an 18% tint of its colour, inside a 2px ring of the full colour. The ring links a row to its segment; the ink icon stays readable on every hue. A transaction without a category gets a grey ring. The chip starts every transaction row and every legend row, and is decoration for screen readers because the name is written next to it.
- **Budget bar:** a thin bar in the category colour, as long as the share used. At 100% and above it turns to the accent, the colour for "needs your attention", and the status line under it says the same in words, so the bar never stands alone.
- **Icons:** 17 inline line icons on the same 24 x 24 grid as the menu icons, each named on the edit page (Food, Coffee, Groceries, and so on).

## References

One dashboard screen from a personal finance app (Monarch) was viewed on Mobbin on 18 December 2026. A free account only opens two screens per search, so that is really the only reference. What was taken is the principle, not the look: content grouped in cards on a canvas, each card with a header that has the title on the left and a summary on the right, the budget section drawn as bars, and recent transactions shown next to the summary. What was not taken: the sidebar, category icons, line charts, and their brand colours.

There is no logo yet. The name "Wragad" is written as text.

## Layout

Phone first. Three states, decided by when the content stops fitting:

| Width | Email list |
|---|---|
| Below 34rem | One column: subject, sender, then badge and time on one line |
| 34rem and up | Two columns: subject and sender on the left, badge and time on the right |
| 56rem and up | The same, with the content width stopping at 56rem and roomier edge spacing |

Navigation follows the flow of Spendee's web app, which the owner chose on 18 December 2026 (it replaced the top bar). The same day the owner asked for Spendee's behaviour and menu icons as well, so they are taken too: the bell opens a panel instead of a page, and the menu icons show the same pictures in the same states. Still not taken: Spendee's colours, its name, and its icon files (each icon is drawn in this repository). The details and the numbered rules are in `docs/16-spec-layout.md` and, for the panel and the icons, `docs/22-spec-notification-panel.md`.

- **60rem and up:** a menu on the left, 15rem wide, the full height of the window. At the top the name Wragad and an outlined "Add transaction" button. Then the main group (Overview, Transactions, Accounts, Budgets, Review, Notifications) and, pinned to the bottom, Inbox, Senders, and Settings.
- **Below 60rem:** a slim top bar with the name and a bell that opens the Notifications panel, with the number not dismissed, and a tab bar fixed to the bottom with Overview, Transactions, Add, Review, and More. The page reserves the bar's height so nothing hides behind it. More opens a page that lists Accounts, Budgets, Inbox, Senders, and Settings.
- **The open page** is marked with `aria-current`, bold text, and a solid icon, plus a `--surface` background in the side menu.
- **Notifications panel:** the bell and the Notifications menu item are buttons that open a modal dialog, docked to the right edge (the whole screen below 34rem) with the page dimmed and blurred behind it. It closes with its Close button, with Escape, or with a click outside, and focus goes back to the button that opened it. It holds the same list as the Notifications page, and Dismiss returns to the page the owner was on. It needs no JavaScript: the browser does the opening, the focus, and the closing (see the glossary: modal dialog, invoker command). It appears at once, with no slide, because MOTION is 1. Its backdrop is the only blur in the interface, within the cap of one or two. Where a browser lacks `closedby`, the click outside does nothing and the other two ways still close it. Rules and tests: `docs/22-spec-notification-panel.md`.
- **Review count:** when transactions wait for review or emails could not be read, Review shows a small count in the accent colour, because it needs the owner's action. A hidden text says "N waiting".
- **Icons:** drawn inline on a 24 x 24 grid in one line style (2 px stroke, round caps and joins), so no outside file is loaded. Each one pictures its own page: a house for Overview, a card with a list for Transactions, a card with a stripe for Accounts, three bars for Budgets, a ticked box for Review, a bell for Notifications, an envelope for Inbox, a funnel for Senders, sliders for Settings. The icon of the open page is solid: closed shapes fill with the text colour and the details inside are cut out in the item's background colour, which is `--bg` in the tab bar and `--surface` in the side menu (contrast 13.67 to 17.21, measured). Every icon sits next to a text label, except the bell in the top bar and the Close button, which carry a hidden name.
- **Where the icons come from:** the owner asked on 18 December 2026 for the same icons as Spendee's web app. The pictures and the open-page state are the same; the drawings are made here, not copied from Spendee's files. This collides with antislop R-04, which warns against a Lucide-like thin rounded set. The owner's request for Spendee's look overrides the warning (R-37), and the icons stay tied to their pages, so each one still means something.
- **Add transaction** in the side menu is outlined, not ink, because every page keeps one ink button for its own main action.
- **The Overview is the home page** (`/`). It steps by month with links to the previous and next month; months that have not come yet are not offered.

## Forms and buttons

- **The primary button** has a `--fg` background with `--bg` text. One per screen. The secondary button has a `--batas` border on `--bg`.
- **Pressed state:** links, summaries, and buttons drop to 70% opacity while pressed (`:active`), so a press registers before the page changes. The Notifications button in the side menu has it too, as the link it replaced did.
- Buttons do not use the accent. The accent is still only for what needs action, and in forms that means a message about an invalid input.
- **Inputs** are at least 44 px tall, with a `--batas` border, and a label that is always visible above them. A hint goes below the label, an error message below the hint.
- **Error messages** are text that starts with "Fix this:", coloured `--aksen`, and the input gets a thicker border. The meaning is not carried by colour alone.
- **Amounts of money** are right-aligned with tabular figures. Their direction is carried by a minus or plus sign and text for screen readers, without colour.
- **Notices** after saving or deleting have a `--bg` background with a shadow, like a small card. After deleting, the Undo button is inside it.
- **The Review queue** uses the `antrean` class, not `daftar`: its rows are not clickable as a whole, because each row has three actions. Confirm is the only ink button in the row, Not a transaction is the secondary button, Edit is a plain link. The amount of money is larger than the row text (1.125rem), because that number is what gets checked.
- **The reading notice** on the Review screen follows the sync notice rules below, including the accent colour when reading stops because the model cannot be reached.
- **The sync notice** on the Inbox page is always there while the Gmail sync is configured: when the last pull happened, its result, and the pull button. Its line is as calm as a card. If the pull failed, the notice uses the accent colour, because it needs action. When the list is empty, the pull button becomes the page's primary button, and the empty block does not carry its own button.

## Empty state

A screen with no content yet is not left as a single grey sentence. Every empty list is replaced by one block that has the same shape on every screen.

- **One area, one group.** The title, the reason, and the button sit in one bordered area. The spacing inside is tighter than the spacing to other content, so the three read as one thing (proximity and common region in Gestalt principles).
- **A dashed border** means this place is waiting for content. Notices use a solid border, so the two are not confused.
- **Fixed reading order:** what is empty (title, bold), why or what will show up later (one to two sentences, `--muted`), then at most one primary button. If the next step is an input that is already right below the block, such as adding a category, the block carries no button and its sentence points to that input.
- **One primary button per screen.** When empty, buttons outside the block are hidden. The button inside the block becomes the only call to action.
- **The frame still shows if its content is actually correct.** An empty monthly overview still shows three totals (Expenses, Income, Cash flow) as Rp0, because zero is the correct total. Made-up example data is never used to fill a screen.
- A block inside a titled section uses a heading one level below it, so the heading order does not skip.

## Theme

Light and dark, both complete. A switch with two buttons, Light and Dark, sits in the top bar on a phone (icons only) and at the bottom of the side menu (icon and word). The reference is the Dark mode switch in the account menu of Spendee's web app, seen on 18 December 2026; only the idea is taken, not its look.

- **No JavaScript.** Each button is a form that posts to `/theme`, which sets a `theme` cookie for one year and sends the owner back to the same page. The page then carries `data-theme="light"` or `data-theme="dark"` on `<html>`. The choice lives in the browser, not in the database.
- **Before a choice**, the app follows the device. The button for the mode in use already looks pressed, drawn by CSS from the device setting, so the switch is right on the very first visit.
- **Dark colours are written once** in the stylesheet and used twice: for `data-theme="dark"` and for a dark device that has not chosen. The Light button pins light even on a dark device.
- **Buttons** are 44 x 44 px at least, named "Light mode" and "Dark mode" for screen readers, and, once a choice is saved, the one in use has `aria-pressed`. Before a choice neither button has it, because the page cannot know the device setting without JavaScript; the pressed look comes from CSS only. They use existing tokens only (`--surface`, `--fg`, `--muted`, `--batas`), so no new contrast pair was added.

## UI text

- Plain English, short sentences, clear subject. Words are chosen for someone who has never seen the app. Since 18 December 2026: "Senders" (not "Sources" or "providers"), "Waiting to be read" (not "Not processed"), "Cash flow" (not "Net"), "Account" (not "Paid with"), "Type" (not "Direction"), "Gmail sync" (not "puller"), and no "queue". The interface switched from Indonesian to English on 18 December 2026, at the owner's request.
- Statuses are written for people: "Waiting to be read", not `baru`.
- Failure messages say what failed and what the next step is.
- No emoji, no em dashes, no promotional words.

## Deliberately absent

Illustrations, animation, and menu items for screens that have not been built. The side menu, the navigation icons, the category icons, and the donut chart exist since 18 December 2026 (see Layout and Breakdown by category). The number cards on Overview exist since 18 December 2026, and their content is always a real total.
