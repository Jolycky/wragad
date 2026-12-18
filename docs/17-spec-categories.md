# Spec: category icons, colours, and the spending chart

Status: draft, 18 December 2026. Requirements are numbered KT-xx.

## Why

The owner asked for Spendee's flow, where each category has an icon and a colour, and the overview breaks spending down with a chart. This change gives Wragad's categories an icon and a colour, shows them next to every transaction, and replaces the bars on the Overview with a donut chart.

## Colours

Seven hues from the reference palette of the dataviz skill, in this fixed order: blue, teal, yellow, pink, green, violet, red. Orange is left out on purpose, because orange in Wragad means "needs your action".

Checked with the skill's `validate_palette.js` on 18 December 2026:

| Theme | Surface | Result |
|---|---|---|
| Light | `#ffffff` | Every check passes except contrast: teal (2.54), yellow (2.05), and pink (2.54) are under 3:1 against white. The dataviz skill's rule for that warning is visible labels or a table view, so the chart always has a text legend with the name, the amount, and the share |
| Dark | `#161513` | Every check passes |

Colour never carries meaning alone: every category also has its name and its icon. That is why these colours are allowed under 3:1 in the light theme, unlike `--batas`, which marks edges whose meaning nothing else carries. WCAG 1.4.11 asks 3:1 for graphics needed to understand the content; here the legend text carries the content.

There are seven colours, so they repeat from the eighth category on, both for chosen and for default colours. When two categories share a colour, the ring no longer tells them apart: the icon and the name in the legend do.

## Requirements

### Data

| ID | Requirement |
|---|---|
| KT-01 | A category has an icon and a colour. Migration `0005` adds the columns `ikon` (text) and `warna` (number 1 to 7) to `kategori`. Both may be empty |
| KT-02 | An empty icon shows as the tag icon. An empty colour takes a slot from the category's ID, so the first seven categories get different colours without anyone choosing; from the eighth on they repeat |
| KT-03 | Only icons from the fixed list and colours 1 to 7 (written as a single digit) are saved. Anything else is rejected with a message. A save that sends only the name keeps the stored icon and colour as they are, including empty ones |

### Settings

| ID | Requirement |
|---|---|
| KT-10 | The category list on Settings shows each category's chip and name, with an "Edit" link |
| KT-11 | `/settings/categories/:id` is an edit page with the name, a choice of icons, and a choice of colours. Every choice has a visible text label |
| KT-12 | Saving returns to Settings with "Saved." A wrong value shows the edit page again with the message next to its field and the input kept |

### Where categories appear

| ID | Requirement |
|---|---|
| KT-20 | Every transaction row (Transactions, Latest transactions) starts with the category chip: the icon in ink on a light tint of the colour, inside a ring of the full colour. A transaction without a category gets a neutral chip |
| KT-21 | The chip is decoration for screen readers, because the category name is written next to it |

### Spending chart

| ID | Requirement |
|---|---|
| KT-30 | "Spending by category" on the Overview shows a donut chart of the month's expenses, one segment per category in its colour, with a thin gap of the card colour between segments. Expenses without a category are grey |
| KT-31 | Next to the chart, a legend lists every category with its chip, name, amount, number of transactions, and share in percent. This legend is the chart's text version, so the chart itself is hidden from screen readers |
| KT-32 | A month with no expenses shows no chart, only the sentence that no expenses are recorded |

## Not built in this change

- Deleting or merging categories.
- Subcategories or labels.
- Hover details on the chart. The app has no client JavaScript, and the legend already shows every value.
