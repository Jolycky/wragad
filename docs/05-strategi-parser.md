# Parser strategy

How to turn email from many banks and e-wallets into transactions, with one general engine and a small configuration per provider.

Status: draft. The senders, subjects, and email shapes in section 1 were checked against the owner's inbox on 6 December 2026. The dates, times, and amounts used as examples in this document are made up: only their shape follows the real emails. What was read was the text version, not the raw HTML, so the HTML table structure still has to be confirmed from the `.eml` files when the fixtures are made.

## 1. Findings from the inbox

### Summary per provider

| Provider | Sender | Email per transaction? | Shape | Verdict |
|---|---|---|---|---|
| SeaBank | `alerts@seabank.co.id` | Yes, most frequently | Neat table | **First parser** |
| Jago | `noreply@jago.com` | Yes | Table, English labels. Debit card emails are a sentence | Second parser |
| BNI (wondr) | `wondr@bni.co.id` | Yes | Nested table with section headings | Third parser |
| Mandiri (Livin) | `noreply.livin@bankmandiri.co.id` | Yes | Table | Fourth parser |
| OVO | `noreply@ovo.co.id` | Yes, but very rarely | Table | Postponed, volume too small |
| ShopeePay | `booking.id@shopee.com` | Yes, but it only contains the order number. The amount is in a PDF attachment | Cannot be read from the email body | Ignored for now |
| GoPay | `no-reply@customers.go-pay.co.id` | **No.** Only a monthly summary | | Not possible through email |
| DANA | Not found | **No email at all** | | Not possible through email |
| BCA, BRI | Not known yet | You do not use them | | Waiting for sample emails |

Of the eight providers you use, four can be relied on through email: SeaBank, Jago, BNI, Mandiri. GoPay and DANA do not send an email per transaction, and ShopeePay hides the amount in a PDF.

Part of this gap closes by itself. Shopee purchases paid with SeaBank Bayar Instan still show up in SeaBank emails with the merchant "Shopee". Top-ups to DANA, GoPay, and ShopeePay also show up in the email from the source bank. What is truly lost is spending from the e-wallet balance itself. For that, see section 8 of the design doc.

### Subjects found

The subject decides the type and direction of a transaction, so this is configuration material.

| Provider | Transaction subjects | Subjects to ignore |
|---|---|---|
| SeaBank | "Notifikasi Transaksi SeaBank Bayar Instan", "Notifikasi Transfer SeaBank", "Notifikasi Top Up e-Wallet di SeaBank", "Notifikasi Transaksi Virtual Account SeaBank", "Pengembalian Dana Berhasil" | |
| Jago | "You have made a payment to ...", "You have made a transfer", "You have made a transaction using your debit card", "Yay! You've received some money", "Your Jago Pocket has received some money from ...", "Money has been reversed" | Lock and unlock card, new Pocket, change card details |
| BNI | "Transaksi berhasil!", "Top-up berhasil!" | "Kode tarik tunai siap digunakan!", "Quick Access ...", "Pengkinian data ..." |
| Mandiri | "Top-up Berhasil", "Transfer Berhasil", "Pembayaran Berhasil" (with and without an exclamation mark) | Every "... Tidak Berhasil", card blocking, monthly statements from `consolidatedstatement@` |
| OVO | "OVO QR Payment Receipt" | All messages from `noreply@ovo.id`, which are promotional |

### Labels and formats found

| Provider | Amount | Destination | Time | Reference |
|---|---|---|---|---|
| SeaBank | "Jumlah", "Biaya" | "Nama Merchant" | "Waktu Transaksi": `01 Jan 2026 09:00`, no time zone | "No. Referensi" |
| Jago | "Amount", "Tip Amount" | "To" | "Transaction Date": `01 January 2026, 09:00 WIB`, sometimes without the comma | None |
| BNI | "Nominal", "Biaya transaksi", "Total" | Under the section heading "Tujuan" or "Penerima", not a label and value pair | "Tanggal" and "Waktu" on two separate lines. Two date formats: `01-November-2026` and `02 Desember 2026` | "Ref ID" or "Nomor Jurnal" |
| Mandiri | "Nominal Top-up", "Biaya Transaksi", "Total Transaksi" | Under the heading "Penyedia Jasa" | "Tanggal" `01 Nov 2026` and "Jam" `09:00:00 WIB` separate | "No. Referensi" |
| OVO | "Pembayaran", "Tip", "Total" | "Nama Toko" | In the email title, not in the table | "No. Referensi" |

Rupiah formats that appear: `Rp 12.300`, `Rp50.000`, `Rp 45.000,00`. All three are already covered by the rule in section 4.

### What this means for the algorithm

The guess that "most are tables" holds for all five providers whose emails can be read. Algorithm B stays the core. But the engine needs four abilities that were not in the original design:

1. **A list of allowed subjects, not a list of ignored ones.** Mandiri sends "Top-up Tidak Berhasil" with exactly the same table as a successful one. If we only filtered the words "promo" and "OTP", failed transactions would be logged as expenses. So each provider lists its valid subjects, and the rest is ignored.
2. **Date and time on separate lines.** BNI and Mandiri split them. The engine joins the `tanggal` and `jam` fields before turning them into a time.
3. **Values under a section heading.** The destination in BNI and Mandiri is not a label and value pair, but the line after the heading "Tujuan" or "Penyedia Jasa". This is handled with a regex pattern in the provider configuration (algorithm A as a complement, as planned).
4. **Duplicate labels and a preference order.** BNI writes "Total" twice. For the amount, the order is: total, then nominal. Total is chosen because it already includes the admin fee, which is real money going out.

Two exceptions to the tables: Jago debit card emails are a single sentence with no merchant and no time (the time is taken from the email date, and the merchant is left empty for you to fill in during review), and ShopeePay, which needs PDF reading.

### Outside the list: merchant receipts

Your inbox also holds receipts from Grab, Apple, Google Play, MyPertamina, and Midtrans. These are not sources of funds, so under the rule in section 5 they are not logged as transactions. Note: if the payment used GoPay, DANA, or a card that does not send email, this receipt is its only trace. This is something to consider for phase 4, not now.

## 2. Flow per email

```
raw email
  1. normalize       HTML to text, table cells stay separate
  2. identify the provider from the sender domain
  3. filter type     transaction, or promo/OTP/login (ignored)
  4. extract         label and value pairs, then map them to fields
  5. validate        amount, time, direction must be present
  6. store           complete: perlu_ditinjau. Incomplete: gagal, shown in Review
```

Steps 1, 5, and 6 are the same for every provider. Steps 2, 3, and 4 are read from the provider configuration.

## 3. Identifying the provider

Use the sender domain, not the email content. The reason: the sender domain is certain and checking it is one table lookup, while email content changes every time a bank redesigns its template.

```
bankmandiri.co.id -> mandiri
jago.com          -> jago
```

Three notes:

- Gmail auto-forward keeps the original `From` header, so the bank's domain is still readable after forwarding.
- Match the domain, not the full address. One bank often has several addresses (`noreply@`, `info@`, `notifikasi@`).
- The sender domain can be faked. The main safeguard is still the secret ingest address and the "forwarded from my Gmail" condition. Every transaction also goes through your review first.

Email from an unknown domain is stored with status `diabaikan`, not thrown away. If it turns out to be a new bank, just add a configuration and parse again.

## 4. Extracting: five algorithms

| | Algorithm | How it works | Strong | Weak |
|---|---|---|---|---|
| A | Regex over the whole text | One pattern per field per bank, for example `Nominal\s*:?\s*Rp\s?([\d.,]+)` | Easiest to write and understand | Breaks when the bank changes the order or the sentence structure. Each bank needs its own pattern for each field |
| B | Label and value pairs | The email is turned into a list of `{label: value}`, then labels are mapped to fields through a synonym dictionary | One engine for all banks. Holds up against changes in order and appearance | Does not work for emails that are sentences |
| C | General heuristic | Find every number starting with `Rp` and score it: near the word "total" goes up, near "saldo" or "biaya admin" goes down | Works for banks that are not known yet | Often picks the wrong number. Cannot guess the merchant |
| D | LLM | Send the email content to a model, ask for JSON | Holds up against any format | Paid per email, financial data goes to a third party, results are not always the same, hard to test |
| E | Template learning or NER | The system learns templates from examples | No hand-written rules needed | Needs a lot of labeled data. Overkill for one person |

### What we use: B as the core, A as a complement, C as a safety net

Transaction emails in Indonesia are usually a details table: rows like "Nominal", "Penerima", "Tanggal", "No. Referensi". Algorithm B takes advantage of that shape. The inbox check (section 1) confirms it for SeaBank, Jago, BNI, Mandiri, and OVO.

The arrangement:

1. **B first.** If amount, time, and direction are found, done.
2. **A for fields B did not find.** For example an email that is a sentence: "Kamu telah membayar Rp25.000 ke Warung X". The regex pattern is written only in that provider's configuration.
3. **C if the provider is unknown or B and A failed.** Its result is always marked as a "guess" on the Review screen and is never confirmed automatically.
4. **D is not built now.** If it is used later, its purpose is to help you draft a configuration for a new bank from one sample email, not to process every incoming email.

### How algorithm B works

**Step 1, take the pairs.** From HTML: each table row with two cells becomes one pair. From text: each line shaped like `Label : value` becomes one pair.

```
Nominal          Rp 150.000,00      -> {"nominal": "Rp 150.000,00"}
Penerima         WARUNG X           -> {"penerima": "WARUNG X"}
Tanggal          06 Des 2026 14:03  -> {"tanggal": "06 Des 2026 14:03"}
```

**Step 2, map the labels.** One shared synonym dictionary, which can be overridden per provider.

| Field | Recognized labels (initial, will grow) |
|---|---|
| jumlah | nominal, jumlah, total, total pembayaran, total transaksi, amount |
| merchant | penerima, nama penerima, merchant, tujuan, dibayar ke, beneficiary |
| waktu | tanggal, waktu, tanggal transaksi, date, time |
| akun | rekening sumber, sumber dana, dari rekening, source |
| referensi | no. referensi, nomor referensi, id transaksi, reference |

**Step 3, turn values into types.** Two small functions that get the strictest tests, because every provider uses them.

*Rupiah.* Formats to handle: `Rp 1.250.000,00`, `Rp1.250.000`, `IDR 1,250,000.00`. The rule: drop the currency symbol. If the last separator is followed by exactly two digits, it is a decimal and is dropped. Every other separator is a thousands separator. The result is an integer.

*Time.* Formats to handle: `06 Des 2026 14:03:22 WIB`, `6 Desember 2026`, `06/12/2026 14:03`. Indonesian and English month names. WIB, WITA, and WIT are converted to UTC. If the email does not state a time zone, assume WIB. If there is no time at all, use the time the email was received and mark it.

### Shape of one provider's configuration

One file per provider, mostly data:

```ts
export const jago: Provider = {
  id: 'jago',
  domains: ['jago.com'],
  subjects: [                         // only these subjects are processed
    { match: /^You have made a payment to/i, direction: 'keluar' },
    { match: /^You have made a transfer/i, direction: 'keluar' },
    { match: /using your debit card/i, direction: 'keluar' },
    { match: /received some money/i, direction: 'masuk' },
    { match: /^Money has been reversed/i, direction: 'masuk' },
  ],
  labels: {                           // additions beyond the shared dictionary
    amount: ['amount'],
    merchant: ['to'],
    time: ['transaction date'],
  },
  patterns: {                         // for debit card emails that are a sentence
    amount: /transaction of (Rp\s?[\d.,]+)/i,
  },
}
```

This still follows the "one bank, one file" rule. The difference: adding a bank mostly means filling in data, not writing new logic. That is the open-closed principle in its simplest form.

## 5. Three traps specific to Indonesia

**One purchase, three emails.** Buying on Shopee and paying with SeaBank can produce a Shopee order email, a ShopeePay email, and a SeaBank email. If all three are logged, the expense is counted three times.

The rule: only email from a source of funds (the bank or e-wallet whose balance goes down) is logged as an expense. Marketplace order emails do not become transactions. Later they may be used to fill in item names, in phase 4.

**A top-up is not an expense.** Topping up GoPay from Mandiri produces "keluar" at Mandiri and "masuk" at GoPay. Your money does not go down, it only moves.

The rule: the `arah` column gets a third value, `pindah`. At first you mark it during review. Once the pattern is visible in real data, an automatic rule is made (for example: going out of a bank to a destination that contains "GOPAY" or "TOPUP").

**The same email, twice.** Already handled by `message_id`. In addition: `kunci_dedup` is built from the provider + the reference number when there is one, so a reminder email with the same reference number does not become a second transaction.

## 6. What changes in the design

- `transaksi.arah` becomes `keluar | masuk | pindah`.
- `transaksi` gets the columns `penyedia`, `referensi`, and `tebakan` (true if it is the result of algorithm C).
- `src/parsers/` contains: `engine.ts` (algorithm B), `rupiah.ts`, `waktu.ts`, `fallback.ts` (algorithm C), and `providers/`, one file per provider.

## 7. Order of work

1. Download sample `.eml` files for SeaBank, Jago, BNI, and Mandiri, at least one per subject in the section 1 table. Anonymize them before saving.
2. Write `rupiah.ts` and `waktu.ts` with their tests. The formats that must pass are already listed in section 1.
3. Write engine B with SeaBank: it has the largest volume and the neatest table.
4. Add Jago, then BNI, then Mandiri. For each provider: fixture first, tests, then configuration.
5. OVO, BCA, and BRI follow if there is a need and sample emails.
6. ShopeePay, GoPay, and DANA are not done through email. Decide their path after the first four parsers have been used for a month and you can see how much is missed.

## 8. Update, 6 December: extra senders and a proposal for extraction layers

Status: proposal, not approved. No code has changed.

### Report from another Claude session

The owner tried logging through another Claude session and brought back a list of senders. The ones that match section 1 are not repeated here.

| Sender | Content according to the report | Status |
|---|---|---|
| `consolidatedstatement@bankmandiri.co.id` | Monthly statement, password-protected PDF | Not checked by me yet. Skipped: not a single transaction |
| `no-reply@flip.id` | Transfers through Flip | Not checked by me yet |
| `no-reply@customers.go-pay.co.id` | Mostly promotions | Consistent with section 1 |
| `info@mail.shopee.co.id` | Shopee orders | Not checked by me yet. Not a source of funds, risk of double logging with ShopeePay |
| `no-reply@grab.com` | Grab receipts | Not checked by me yet |
| `noreply@pertamina.com` | MyPertamina receipts | Not checked by me yet |
| `noreply@midtrans.com` | QRIS for many merchants, merchant name in the sender name | Not checked by me yet |
| `payments-noreply@google.com`, `no_reply@email.apple.com`, `billing+...@stripe.com` addresses, `no-reply@blibli.com` | Bills and subscriptions | Not checked by me yet |

Two things in that report do not match the inbox:

- **SeaBank does send email.** The report says SeaBank has no email. A search for `from:seabank.co.id` today found many emails from `alerts@seabank.co.id`. SeaBank stays the first parser.
- **OVO has two domains.** `noreply@ovo.id` holds promotions, receipts come from `noreply@ovo.co.id`. Domain matching must name `ovo.co.id`, not `ovo.id`.

What we took from the report: match senders by domain (already the case in section 3), and the subject "Money has been reversed" from Jago goes into the excluded list together with "Tidak Berhasil" from Mandiri. The subject allowlist already rejects both without an extra rule.

### Proposal: four layers, cheapest first

The owner wants manual entry to be available, and is open to AI or machine learning for better accuracy.

| Layer | What for | Cost | Result |
|---|---|---|---|
| 1. Manual entry | Cash, DANA, GoPay, anything without email | Zero | Valid right away |
| 2. Rules (engine B in section 4) | Banks with a fixed format: SeaBank, Jago, BNI, Mandiri | Zero | Valid if every required field is filled |
| 3. LLM as a fallback | Email that passes the sender check but fails layer 2, and long-tail senders (Midtrans, Grab, Pertamina, Stripe, Apple, Google) | Per email, only for failures | Always marked as a guess, goes to Review |
| 4. Claude through MCP | Filling in old history in one run, and asking about the data | Subscription quota | Done by a person together with Claude |

Why this order:

- **Rules are more accurate than an LLM for fixed formats.** Bank emails have the same table every time. Rules read numbers exactly as written and can be tested with fixtures. An LLM can misread a digit, and the mistake is not visible.
- **An LLM wins on the long tail.** Ten merchants with ten formats are not worth ten parsers. One call with structured output replaces all of them, as long as the result is reviewed.
- **Our own machine learning model is rejected.** It needs hundreds of labeled emails and retraining every time a format changes. An LLM does the same job without training.
- **MCP is not the daily path.** It needs an open Claude session. For old history it actually fits, because it is done once and supervised.

Layer 3 changes the old decision "no LLM per email" into "an LLM only for emails the rules failed to parse". Parsers stay pure functions: the LLM call happens outside the parser, after the parser returns `null`.

### What the owner must decide before layer 3 is built

- **Bank email content is sent to a model provider.** Workers AI: the data stays at Cloudflare, no extra key, smaller models. Claude API: more accurate, needs an API key and pay-per-use, email content is sent to Anthropic.
- **The cost has not been calculated.** The volume is small because it is only failed emails, but the figure should be checked on the pricing page when planning, not estimated.

### Note, 18 December 2026

The owner chose to build layer 3 first, before the rule parsers, because the rule parsers are waiting for sample emails from him. The model provider can be chosen through `.env`, with Ollama on your own computer as the option that sends no data out. Details are in [document 15](15-spesifikasi-tinjau-ai.md).

### Effect on the phases

The original plan, before the 18 December note above: manual entry needs the transaction table, so it goes into phase 2 together with the first parser. Layer 3 is done after the four bank parsers are running, so you can first see how many emails really fail. The order for layer 3 has since been replaced, and manual entry already happened in that order.
