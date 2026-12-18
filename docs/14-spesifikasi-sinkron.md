# Specification for pulling email from Gmail

Written 18 December 2026. Each requirement points to the test or check that proves it.

## Scope

Pulling email from a Gmail mailbox through IMAP, signed in with the owner's Google account (the sign-in is written in [document 21](21-spec-gmail-connect.md)), automatically every few minutes and through a button on the Inbox page. One new dependency, `imapflow`.

Out of scope: reading email contents into transactions (the parser) and the Review screen. Each is its own phase. The Cloudflare path has no Gmail sync, because email arrives there through Email Routing.

## Why IMAP, and how it signs in

The owner chose two paths, OAuth and IMAP (see [document 13](13-cerita-pengguna.md)). IMAP was built first and signed in with an app password in `.env`. On 18 December 2026 the owner asked for a button instead of a password in a file, so the app password path was removed and the sign-in became Google's OAuth ([document 21](21-spec-gmail-connect.md)). The pull itself stayed IMAP: Gmail's IMAP accepts an OAuth access token (the XOAUTH2 mechanism), so only the way the connection is opened changed.

The cost is the scope. IMAP only accepts the full-mailbox scope, so the connection could read the whole mailbox, not only bank emails. That is why the Gmail sync is limited in three ways: it only reads, it only requests email from active providers, and the sign-in data (client secret and refresh token) is never shown on a page, put in a URL, or written to the log.

## Requirements

### Read only

| No. | Requirement | Proven by |
|---|---|---|
| SK-01 | The mailbox is opened in read-only mode (the `EXAMINE` command), so the server rejects any change | WB-182 checks `readOnly`. The `EXAMINE` command is visible on the fake IMAP server, see "Tried by hand" |
| SK-02 | Email contents are fetched without marking them read (`BODY.PEEK[]`) | WB-182 checks that what is requested is `source`. The `BODY.PEEK[]` command is visible on the fake IMAP server |
| SK-03 | The Gmail sync has no command to delete, move, or flag email | Read from `src/imap.ts`: apart from connecting, locking the mailbox, and logging out, it only calls read operations, namely `list`, `search`, `fetch`, and `fetchOne` |

### What is pulled

| No. | Requirement | Proven by |
|---|---|---|
| SK-10 | Only email from the domains of providers that are active on the Senders page is requested from the server. The server search matches text fragments, so the results are filtered again: only addresses with that domain or its subdomains are downloaded | WB-170, WB-182 |
| SK-11 | With no active provider, no connection is opened at all | WB-172 |
| SK-12 | Email is searched at most `SYNC_SINCE_DAYS` days back, default 30 | WB-170 |
| SK-13 | Email that is already saved is not downloaded again. The identifier is the `Message-ID`. Email without a `Message-ID` is downloaded again on every sync, because it can only be recognized after its contents are read | WB-171 |
| SK-14 | Email without a `Message-ID` gets a fingerprint of its contents, so it is still not duplicated. Exception: ones that are also over 5 MB are not downloaded, so the identifier is the sender and time received. Two large emails without a `Message-ID` from the same sender in the same second will be treated as one | WB-177, WB-173 |
| SK-15 | Email over 5 MB is not downloaded. Only its sender and subject are saved | WB-173 |
| SK-16 | One sync processes at most 100 new emails, newest first, including ones that are too large. The rest are pulled next time | WB-174 |
| SK-17 | The arrival time that is saved is when Gmail received the email, not when it was pulled | WB-170 |
| SK-18 | Pulled email goes through the same provider rules as the other entry points | WB-170 |
| SK-19 | In Gmail the All Mail folder is opened, so archived or labeled email is read too. Servers without that folder use INBOX | Tried with the fake IMAP server |

### When it pulls

| No. | Requirement | Proven by |
|---|---|---|
| SK-20 | The Gmail sync only runs while Gmail is connected, which means an address and a refresh token are saved (GC-23 in document 21). Otherwise the automatic pull does nothing, and the button and `/sync` do not exist | WB-178, WB-279, BB-28, BB-45, BB-49 |
| SK-21 | Automatically once when the app starts, then every `SYNC_INTERVAL_MINUTES` minutes, default 15, at most 1440. A value of 0 means only through the button. A value that is not a number is replaced with the default | Read from `src/node.ts`, and tried by hand with the value `abc`. No automated test yet |
| SK-22 | The "Pull emails now" button on the Inbox page runs one sync, then returns to the list | WB-179 |
| SK-23 | Only one sync at a time. The automatic sync and the button do not collide | WB-176 |
| SK-24 | The button is guarded by the same origin check as the other forms | WB-179 |

### What the user sees

| No. | Requirement | Proven by |
|---|---|---|
| SK-30 | The Inbox page says when the last sync was and its result: how many new, how many already there | WB-179 |
| SK-31 | A failed sync is shown in the accent color, names the kind of cause and what to do. Login rejected (Google no longer accepts the connection, so the text says to connect Gmail again on Settings, with a link to the Gmail card), connection failed or dropped, and search rejected by the server are told apart from an empty mailbox | WB-175, WB-183, WB-278, seen in the browser |
| SK-32 | The original message from the server only goes into the app log. It is not saved in the database and not shown on the page | WB-175 |
| SK-33 | Until Gmail is connected there is no button, and the empty state links to the Gmail card on Settings. Where there is no Gmail sync at all (Cloudflare), it says that email arrives through Email Routing or the webhook | WB-31, WB-178, WB-278 |
| SK-34 | While the list is still empty, pulling email is the only primary button. Once there is content, it becomes a secondary button | WB-179 |
| SK-35 | A sync record that is broken or has the wrong shape does not break the page | WB-180 |
| SK-36 | Failing to close the connection does not replace the sync result that was already saved | WB-181 |

### Secrets

| No. | Requirement | Proven by |
|---|---|---|
| SK-40 | The client secret and the refresh token are kept in the `settings` table and are never shown on a page, put in a URL, or written to the log. The access token is asked for before every pull and is not kept. Google's error answers reach the log only as an error code | GC-04, GC-16, GC-20, GC-24 in document 21: WB-273, WB-276, WB-277, BB-49. WB-175 checks that only the kind of failure is saved |

## Tried by hand

The automated tests for `src/imap.ts` use a fake client (WB-182, WB-183), so what they prove is the calls to the library, not the conversation with the server. For that, it was tried against a fake IMAP server on this computer, with a self-made certificate. The commands that server received from the Gmail sync, recorded when the sign-in was still an app password (hence `LOGIN`):

```
LOGIN
LIST "" "*"
EXAMINE "[Gmail]/Semua Email"
UID SEARCH SINCE 17-Nov-2026 OR OR OR FROM bni.co.id FROM jago.com OR FROM bankmandiri.co.id FROM ovo.co.id FROM seabank.co.id
UID FETCH 11 (UID ENVELOPE INTERNALDATE RFC822.SIZE)
UID FETCH 11 (BODY.PEEK[] UID)
LOGOUT
```

Through the running app, the button was pressed in the browser, one email labeled `[UJI]` came into the list, and the notice was written. After the fake server was stopped, the same button showed a connection failure. A rejected login was also tried and was read as a login failure.

With the Google sign-in the first command is `AUTHENTICATE XOAUTH2` instead of `LOGIN`, and the rest is meant to be the same. That was not tried again against the fake IMAP server. What is tested is what the library is given: the address and an access token (WB-182, WB-277).

## Not proven yet

- **Real Gmail.** The fake server answers the way I wrote it, so it proves the commands sent, not Gmail's answers. Not seen yet: the name of the All Mail folder in the owner's account, a `FROM` search with many domains on Gmail, whether email stays unread after it is pulled, and that Gmail accepts the access token this way.
- **The Google sign-in.** Only tried against a fake Google server (document 21). The first real connection is the owner's.
- **The automatic sync every few minutes** has not been left running for a long time.
- **Large mailboxes.** The limit of 100 emails per sync was picked by estimate, not measured.
- **Docker.** The image with the new dependency has not been built.
