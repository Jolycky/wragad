# Spec: Accounts

Status: draft, 18 December 2026. Requirements are numbered AK-xx.

## Why

The owner chose an Accounts page from Spendee's flow: cash, cards, and bank accounts each with a balance, and one total. Spendee calls them wallets; Wragad uses "accounts", the word already on the transaction form ("Paid with").

## How a balance is counted

Transactions already carry the account as free text in `transaksi.akun`. An account here is a name plus an opening balance. Its balance is:

opening balance + confirmed income − confirmed expenses, over every transaction whose account text matches the name, ignoring upper and lower case.

The case is ignored for the letters A to Z only (SQLite's `NOCASE`). "BCA" and "bca" match; "Épargne" and "épargne" do not. Bank and wallet names here are almost always plain letters, so folding every alphabet would need a stored second key for a case that has not come up. If it does, write the name the same way on both sides.

Transactions waiting in Review and deleted transactions are not counted, the same rule as the Overview. Transfers between your own accounts are not modelled yet: moving money from a bank to cash shows as an expense in one account only if you record it so.

## Requirements

### Data

| ID | Requirement |
|---|---|
| AK-01 | Migration `0006` adds a table `akun` with `id`, a unique `nama` (case-insensitive), `saldo_awal` (whole rupiah, may be negative for a card that starts in debt), and `dibuat_pada` |
| AK-02 | The balance is counted when the page is read, from the rule above. It is never stored |
| AK-03 | Renaming an account also renames the account text on its transactions, so the balance follows. The two writes are not one database transaction (the store has none), so the transactions are renamed first and the account second. If the second write fails, the error page appears and saving the same form again finishes the rename |

### Pages

| ID | Requirement |
|---|---|
| AK-10 | `/accounts` shows a focal card "Total balance" (ink background) with the sum of all balances, then a card listing each account with its name, number of transactions, and balance. A negative balance has a minus sign and the hidden word "Minus", not colour alone |
| AK-11 | Account names that appear on transactions but are not set up are listed under "Not set up yet" with a link that opens the add form with that name filled in |
| AK-12 | `/accounts/new` and `/accounts/:id` have two fields: name, and opening balance. The opening balance may be empty (zero) or start with a minus sign. Wrong input is rejected with the message next to its field |
| AK-13 | Empty state: no accounts and no account names on transactions. It says what an account is for and offers "Add account" |
| AK-14 | The transaction form suggests the set-up account names in its "Paid with" field (a plain HTML datalist) |

### Navigation

| ID | Requirement |
|---|---|
| AK-20 | Accounts sits in the side menu after Transactions. On phones it is listed on the More page, and More is marked open on Accounts pages |

## Not built in this change

- Transfers between your own accounts.
- Deleting an account.
- Filtering the transaction list by account.
- Bank sync per account. Emails stay the way transactions arrive.
