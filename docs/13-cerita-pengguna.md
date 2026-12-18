# User stories and flow references

Written 18 December 2026 from the owner's request. This document answers one question: which stories can already be done, which cannot, and what is holding them back.

There are two end goals. First, tracking the owner's own finances. Second, other people can install and use the system easily. One thing sets Wragad apart from similar apps: transactions are recorded on their own from bank and wallet emails.

## User stories

Status "Works" means there is an automated test that proves it. "Partial" means some parts work and some do not yet. "Not yet" means there is no code yet.

| No. | As a user, I can | Status | Evidence or what is holding it back |
|---|---|---|---|
| CP-01 | Add transactions by hand | Works | TR-20 to TR-27 in [document 12](12-spesifikasi-transaksi.md) |
| CP-02 | Get transactions recorded on their own from the email of an account I have logged in to | Partial | Emails are already pulled on their own from Gmail through IMAP ([document 14](14-spesifikasi-sinkron.md)), signed in with a Connect Gmail button on Settings ([document 21](21-spec-gmail-connect.md)). Only tried with a fake mail server and a fake Google so far. If the AI reader is on, each email the AI reader processes ends up in one of three places: a transaction waiting on the Review screen, judged not a transaction and ignored, or couldn't be read and shown in Review with the reason ([document 15](15-spesifikasi-tinjau-ai.md)). Emails stay Waiting to be read when the model cannot be reached or the per-read limit is reached. Not done yet: a rule parser without AI, and a first connection to the real Google |
| CP-03 | Rely on the system to sort out which emails are transactions | Partial | Sender and subject rules work (SP-01 to SP-05). A classifier based on email contents can be trained through the notebook (CP-12), but the app does not use it yet |
| CP-04 | Add from a receipt photo | Not yet | The AI provider layer exists, but reading images needs a model that can see. No local model on the owner's computer can do that yet, and file upload needs a size limit and its own storage |
| CP-05 | Use it on different devices | Partial | The email screens were checked from 320 to 1280 px. The transaction, Overview, Senders, and Settings screens were only checked at 375 and 1280 px. The app can still only be opened from the computer it runs on. Opening it from a phone needs login first |
| CP-06 | Pick the LLM to use, or connect through MCP | Partial | MCP works for clients that speak MCP over HTTP with a Bearer header (WB-161 to WB-164). Only tried with a client from the MCP SDK, not with Claude Desktop or other clients. Email contents read by the client are also sent to that client's model provider. The AI reader inside Wragad can use Ollama, OpenAI, Gemini, or Claude through `.env` (TA-01, WB-201). Only tried with Ollama |
| CP-07 | Set which sender emails are read | Works | SP-01 to SP-09. The domains of active providers also decide which emails are requested from Gmail (SK-10). Subject keywords only apply after the email is downloaded |
| CP-08 | Use it without learning first | Partial | The flow follows the patterns in the reference section. The five-second test with the owner has not been run |
| CP-09 | Store data persistently | Works | BB-23, BB-26 |
| CP-10 | Press a button to sync email right now | Works | SK-22, SK-23, SK-30 in [document 14](14-spesifikasi-sinkron.md). The pull button only pulls. Reading through the button on the Review screen is proven by WB-203 and was tried in the browser. If AI is on, the automatic sync is followed by reading, but that automatic path has not been tried with a real sync |
| CP-11 | Sync and read transactions through MCP | Partial | Reading emails that have already arrived and recording them works (WB-160 to WB-167). Recorded emails are marked read and cannot be recorded twice. Pulling new emails from Gmail through MCP does not exist yet: the Gmail sync exists, but it is not exposed as an MCP tool yet |
| CP-12 | Rely on a machine learning model to recognize transaction emails, with a notebook that can be run again | Partial | The export script and notebook exist (WB-190 to WB-194). The notebook was run to the end with made-up data, not with real emails. The app does not use the model yet: that waits on numbers from the owner's data |
| CP-13 | Install it for myself even if I am not the project owner | Partial | Works with one Docker command, one user per install (already decided). The README has the steps for creating one's own OAuth client in Google Cloud ("Connecting Gmail"), written from Google's documentation and never followed through on the real Google. Not done yet: a guide that someone other than the author has tried |

## Senders and Settings screen requirements

| No. | Requirement | Checked by |
|---|---|---|
| SP-01 | Emails from the domain of an active provider, including its subdomains, that pass the subject rules (SP-03) get the Waiting to be read status. Domains that only look similar are not recognized | WB-131, WB-132, BB-25 |
| SP-02 | Emails from other senders are still saved and get the Ignored status | WB-137, WB-145, BB-25 |
| SP-03 | Reject words win over accept words. If accept words are set, the subject must contain one of them | WB-132 |
| SP-04 | Default providers are installed once. Ones the user has changed are not overwritten | WB-134 |
| SP-05 | Rules survive after the app restarts | BB-26 |
| SP-06 | Providers can be added and edited. A duplicate domain is rejected with a message at its field | WB-135, WB-142, WB-143 |
| SP-07 | A pasted full address is trimmed down to its domain | WB-133 |
| SP-08 | A missing default provider can be installed again | WB-144 |
| SP-09 | The Senders screen counts emails per status and says when the last one arrived | WB-141 |
| SP-10 | The display name can be saved, cleared, and is shown on the Overview | WB-151 |
| SP-11 | Categories can be added and renamed. Duplicate names and empty names are rejected | WB-136, WB-152, BB-27 |
| SP-12 | The Settings page states that the webhook secret, the MCP token, and the AI key are not managed from the web. Where the Gmail card is shown, it adds that the Gmail sign-in is the one exception. Without the card (Cloudflare) the sentence is left out, because "above" would point at nothing | WB-150, WB-273 |
| SP-13 | Form contents are shown as characters, and forms from other sites are rejected | WB-153, BB-27 |

## Empty state requirements

| No. | Requirement | Checked by |
|---|---|---|
| KK-01 | Every empty list shows one block: a heading that says what is empty, a sentence with the reason, and at most one button | WB-31, WB-110, WB-122, WB-140, WB-150 |
| KK-02 | An empty screen has only one primary button | WB-31, WB-110 |
| KK-03 | An empty Overview still shows two totals as Rp0 | WB-122 |
| KK-04 | No made-up sample data on any screen | Read from the code: there is no sample text in `src/` |
| KK-05 | Text inside the block and its border pass contrast | Measured: text 6.32:1 light and 6.69:1 dark. Border 3.52:1 light and 4.65:1 dark |

## Flow references

Collected through web research on 18 December 2026. Anything that could not be verified from the product's site or help pages was left out.

Patterns used by most finance tracking apps, and Wragad's position on each:

| Pattern | Seen in | In Wragad |
|---|---|---|
| Automatic import sits next to manual entry, it does not replace it | [Bankless Budget](https://banklessbudget.com/), [FinArt](https://finart.app/), [YNAB](https://support.ynab.com/en_us/how-to-add-transactions-in-ynab-HyDwA_byi) | Followed. Manual entry already worked first |
| Four to six main sections: home or overview, transaction list, settings | Bankless Budget, FinArt, YNAB | Followed. Six menu items: Review, Inbox, Transactions, Overview, Senders, Settings |
| Category suggested by the system, then corrected on the transaction | Bankless Budget, FinArt | Planned together with the email reader |
| Imported results can still be edited | Bankless Budget, FinArt, [Equilibrio](https://workspace.google.com/marketplace/app/equilibrio/1022979622650) | Followed. The edit form is the same for every source |
| Import reports its counts, for example how many emails were read and how many transactions were added | Bankless Budget, [YNAB](https://support.ynab.com/en_us/linked-accounts-in-ynab-B1991f2Cc) | Works on the pull button: how many new emails and how many already existed (SK-30). The pull button shows no transaction count, because reading the emails runs separately, in the AI reader |
| A confirmation queue before transactions are counted | Only YNAB and Equilibrio | Partly used: only for doubtful read results (status `perlu_ditinjau`) |
| Receipt photo as a second way in | Money Lover, Finma | Planned (CP-04) |

Apps that read email do it in three different ways: reading one Gmail label the user created (Bankless Budget), reading the whole inbox through OAuth ([Receiptle](https://github.com/FedericoDeniard/money-tracker)), or the user sending one email by hand (Equilibrio). Some vendors admit that not every bank email format can be read. That is why Wragad saves the raw email first and shows the ones that couldn't be read.

Gmail limits that shape the design:

- The Gmail read permission (`gmail.readonly`) is in the restricted group. Public apps that use it must pass Google's review, and a yearly security assessment if the data is stored on a server ([source](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)).
- Personal use and Testing status are exempt. In Testing status there are at most 100 test users, and the permission expires after 7 days ([source](https://support.google.com/cloud/answer/15549945)).
- IMAP with OAuth only accepts the scope `https://mail.google.com/`, the full-mailbox scope, not `gmail.readonly` ([source](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol)). Wragad uses IMAP, so its consent screen is wider than what it does (document 21).
- App passwords need 2-Step Verification, are not recommended by Google, and give access to the whole account, not only reading ([source](https://support.google.com/mail/answer/185833)).

What this means for CP-13: other people who install Wragad must create their own OAuth client in Google Cloud (the README explains how). There is no "click login and it works" path for many people without Google's review. The app password path was removed on 18 December 2026, see the row "How Gmail signs in, later on 18 December 2026" in the table below.

## Owner's decisions, 18 December 2026

| Question | Decision | Consequence |
|---|---|---|
| How to read Gmail | Both: OAuth with read-only permission as the main path, IMAP with an app password as an option | One IMAP dependency. Document 07 already has a note about this decision. The flow details are written when that phase is planned. Replaced later the same day, see the next row |
| How Gmail signs in, later on 18 December 2026 | A Connect Gmail button with Google sign-in. No address or password in `.env`. The owner chose it over keeping the app password | The app password path is gone. The pull stays IMAP, with an OAuth access token, because IMAP only accepts the full-mailbox scope and its consent screen is wider than "read-only" (document 21). The client secret and refresh token are stored in the database |
| AI provider | Can be picked through `.env` (Claude, Gemini, OpenAI, or local Ollama), off by default | There are no rule parsers yet, so for now the AI reader's bulk read takes the emails that pass the Senders rules. The "Read with AI" button on a single email page reads that email even if it was ignored, because you chose it. Later, once rule parsers exist, it will only be used when the rules fail to read an email, and for receipt photos. If a cloud provider is picked, email contents and photos are sent there |
| Training data for the email classifier model | A notebook and an export script. The owner runs them on their own email | Data and model live in `privat/`. The notebook goes into the repo without output |
| Used by other people | One user per install | No owner column in the tables, no account sign-up |
