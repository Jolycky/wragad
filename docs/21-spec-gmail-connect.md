# Specification for connecting Gmail with Google sign-in

Written 18 December 2026. Each requirement points to the test or check that proves it. It replaces the app password path of [document 14](14-spesifikasi-sinkron.md): the owner asked for a button instead of an address and password in `.env`.

## Scope

A **Connect Gmail** button on the Settings page. The owner signs in at Google once, and Wragad keeps a refresh token so it can read the mailbox with the same read-only IMAP pull as before. No new dependency: `imapflow` already accepts an OAuth access token, and the three calls to Google (sign-in page, token, revoke) use the `fetch` that Node has.

Out of scope: Gmail API instead of IMAP, more than one mailbox, encrypting the token in the database, the Cloudflare path (it has no Gmail sync, email arrives through Email Routing).

## What the owner does once

Google does not allow an app to sign in without its own client. So there is one setup in Google Cloud, written step by step in the README:

1. Create a project and an OAuth client of type **Desktop app**. Google then accepts any `http://127.0.0.1:<port>` address as the return address.
2. On the consent screen, add the owner's Gmail address as a test user, or publish the app ("In production"). While the status is "Testing", Google ends the sign-in after 7 days and the owner must connect again.
3. Paste the client ID and client secret into the Gmail card on Settings, and press Connect Gmail.

The secret of a Desktop client is not secret in the way a password is (Google says so in its own documentation), but Wragad still treats it as one: it is stored, never shown again, never logged.

## Checked against the sources on 18 December 2026

- IMAP with OAuth needs the scope `https://mail.google.com/` and the SASL XOAUTH2 mechanism ([Google, OAuth 2.0 for IMAP](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol)). It is the full mailbox scope, wider than what Wragad does. Wragad still only runs read commands (SK-01 to SK-03), but the Google consent screen will say "read, compose, send, and permanently delete". That is Google's wording for the scope, not something Wragad does.
- `imapflow` takes `auth: { user, accessToken }` and does not refresh the token, so Wragad asks Google for a fresh access token before every pull.
- An access token lasts about an hour, and a session started with it is limited to that time. A pull takes seconds, so this does not matter here.
- A refresh token stops working when the owner changes the Google password, removes Wragad at myaccount.google.com/permissions, or (in "Testing" status) after 7 days. Wragad has to notice this and ask for a reconnect.

Not checked: the exact menu names in the Google Cloud console, which change from time to time. The README names the steps, not the buttons, and says so.

## Requirements

### Where the connection lives

| No. | Requirement | Proven by |
|---|---|---|
| GC-01 | The address and password are not read from `.env` any more. If `GMAIL_USER` or `GMAIL_APP_PASSWORD` is still set, the log says once that they are ignored and where to connect | BB-49 |
| GC-02 | Settings has a Gmail card on the Docker and Node path. On Cloudflare there is no card, because there is no Gmail sync there | WB-273 |
| GC-03 | The card has three states. Not connected: two fields (client ID, client secret) and a **Connect Gmail** button. Connected: the address and a **Disconnect** button. Connected means both the address and the refresh token are saved, so a save that stopped halfway shows the not-connected card. Needs reconnecting: the last pull was refused by Google, shown in the accent colour with the button **Connect Gmail again** | WB-273, WB-278 |
| GC-04 | The client secret is never shown again. When it is already saved, the field is left empty and says "Saved. Leave empty to keep it", and an empty field keeps the saved one | WB-273, BB-49 |
| GC-05 | The client ID is required and at most 200 characters. The secret is required the first time and at most 200 characters. An error stays next to its field and keeps what was typed. A line above the form says how many fields need fixing and is read out by screen readers, and the first wrong field takes focus, so the browser scrolls to it instead of stopping at the top of the long Settings page | WB-273 |

### Signing in

| No. | Requirement | Proven by |
|---|---|---|
| GC-10 | **Connect Gmail** saves the client, then sends the browser to Google with: `response_type=code`, the client ID, the return address, the scope `https://mail.google.com/ openid email`, `access_type=offline`, `prompt=consent` (so Google always returns a refresh token), a random `state`, and a PKCE challenge (`S256`) | WB-274, BB-49 |
| GC-11 | The return address is `/gmail/callback` on the address the app was opened at, with `localhost` written as `127.0.0.1` (Google's rule for loopback addresses) | WB-274 |
| GC-12 | The return is accepted once. `state` must match the one saved, be at most 10 minutes old, and is deleted when used. A wrong, missing, repeated, or old `state` saves nothing and the page says the sign-in did not match or expired. Two identical returns at the same moment count as a repeat: only the first one reaches Google | WB-275, BB-49 |
| GC-13 | If the owner says no at Google (`error=access_denied`), nothing is saved and the page says Google did not give access | WB-275 |
| GC-14 | The code is exchanged on the server with the client secret and the PKCE verifier. The answer must hold a refresh token and an ID token with an email address, otherwise nothing is saved and the page says what is missing | WB-275, WB-276 |
| GC-15 | The address comes from the ID token that Google sent straight to the server over TLS. It is not checked against Google's keys, because it did not pass through the browser | WB-276 |
| GC-16 | What is saved: the client ID, the client secret, the address, and the refresh token, in the `settings` table (no new migration). The secret and the token are never shown on a page, never in a URL, never in the log. The ID is shown back in the form, and the address on the card. A new sign-in saves in an order that keeps the pair whole: the old address is cleared, then the token is written, then the new address. Stopping halfway leaves Gmail not connected, never an address with another account's token | WB-273, WB-276, BB-49 |
| GC-17 | After connecting, the Inbox shows the pull button without restarting the app, and the automatic pull uses the connection on its next turn | BB-49 for the button. The next turn of the timer is read from `src/node.ts` and is not tested, see "Tried by hand" |
| GC-18 | When a sign-in succeeds, the result of the last pull is forgotten, so an old refusal does not show next to the new connection. A refused or failed return changes nothing, because the saved token is still the refused one | WB-278 |

### Pulling

| No. | Requirement | Proven by |
|---|---|---|
| GC-20 | Every pull first asks Google for a new access token with the refresh token, then connects with XOAUTH2. Nothing is kept between pulls | WB-277 |
| GC-21 | If Google refuses the refresh token or the client (`invalid_grant`, `invalid_client`, or `unauthorized_client`), the pull fails with the reason `login`. The Inbox and the Settings card both tell the owner to connect again, and the Inbox notice links to the Gmail card | WB-175, WB-277, WB-278 |
| GC-22 | If Google cannot be reached (a dropped connection, or no answer within 15 seconds), answers with a server error (500 and above), answers 429, or answers 200 with a body that cannot be read (cut off, or not JSON), the reason is `koneksi`. An error answer with a body that is not JSON is judged by its status | WB-277 |
| GC-23 | The automatic pull and the button do nothing when Gmail is not connected. No failure is written for that | BB-45 (the automatic pull at startup stays silent), BB-28 and BB-49 (no button, `/sync` is a 404), WB-279 (the same after Disconnect) |
| GC-24 | The text from Google's error answers goes to the log only as the error code (`invalid_grant`), never the whole answer | WB-277 |

### Disconnecting

| No. | Requirement | Proven by |
|---|---|---|
| GC-30 | **Disconnect** asks Google to revoke the refresh token, then removes the address and the token from the database. The client ID and secret stay, so connecting again is one click | WB-279, BB-49 |
| GC-31 | If Google cannot be reached, or does not confirm the revoke (it answers with an error, for example for a token that was already cancelled), the local data is removed anyway, and the page says that Google did not confirm and to also remove Wragad at myaccount.google.com/permissions | WB-279 |

### Safety

| No. | Requirement | Proven by |
|---|---|---|
| GC-40 | The three forms (client, connect, disconnect) are guarded by the same-origin check and the 20,000-byte limit of the other forms | WB-280, BB-49 |
| GC-41 | The page security policy allows a form to end at `accounts.google.com`, because Chrome applies `form-action` to the redirect after a form is sent. Nothing else outside the app is allowed. Both halves were seen in a browser, see "Tried by hand" | WB-280 |
| GC-42 | The return address is a GET without side effects other than the one saved sign-in, which is why `state` is checked before anything else | WB-275 |
| GC-43 | `GOOGLE_BASE_URL`, which exists only so tests can use a fake Google, is accepted only when its host is `127.0.0.1`, `localhost`, or `[::1]`. Any other value stops the app at startup, so a stray value cannot send the client secret or the token to another host. The host is read from the parsed address, so `127.0.0.1.example.test` and `127.0.0.1@example.test` are refused | WB-274 |

## What this does not make safer

The refresh token and the client secret sit in the SQLite file, unencrypted, like the rest of the data. The app has no login and only answers on `127.0.0.1`, so the file is the weak point: whoever can read the Docker volume or `data/wragad.db` can read the owner's mailbox until the token is revoked. Google asks for the client secret together with the refresh token, so both go when the file does. Disconnect, or removing Wragad at myaccount.google.com/permissions, revokes it. Encrypting it would need a key stored somewhere else, which is a decision for a later phase.

## Tried by hand

Not tried against the real Google from start to end. The tests use a fake Google server on this machine (`GOOGLE_BASE_URL`, only meant for tests) and a fake IMAP client. The first real connection is the owner's, and the first thing to check afterwards is that the emails in Gmail are still unread. If **Connect Gmail** does nothing on that first try, open the browser console: a line saying `form-action` blocked the request names the address to add to the page policy in `src/app.ts`.

What was tried in a browser on 18 December 2026, with made-up values only:

- **The card.** At 375 px in Light: not connected, wrong form, client saved, connected, and needs reconnecting. In Dark: wrong form, connected, and needs reconnecting. At 1280 px: not connected and wrong form in Light, wrong form in Dark. Fields and buttons are 44 px high, nothing scrolls sideways, and the focus ring shows in both themes. The notice, description, and error texts were measured and pass 4.5:1 in both themes. After a wrong form the page opens with the first wrong field focused and the whole card in view.
- **The page policy.** With a fake Google on `127.0.0.1:8899`, the browser blocked the redirect that follows the form and logged the `form-action` message, so the allowance for `accounts.google.com` is needed. With the real Google addresses, Chrome let the form end at `https://accounts.google.com/signin/oauth/error`, where Google answered "Error 401: invalid_client" for the made-up client ID. That check sent Google a made-up client ID, a random `state`, and a PKCE challenge, and nothing else. Not seen: a real client, the consent page, and the way back, which only the owner's first connection will show.
- **The buttons**, against the fake Google on this machine. **Connect Gmail again** was blocked as above. **Disconnect Gmail** reached the fake as a revoke call, and the card went back to not connected with the client kept and a line saying so. **Try pulling again** on the Inbox reached the fake as a token call, and the notice stayed.
- **A mistake this found.** The first version put `#gmail` on the form action so that a wrong form would stop at the card. The browser carries a fragment over a redirect, so Google's address ended with `#gmail`. It did no harm, but it is not ours to send. The action has no fragment now, and the first wrong field takes focus instead (WB-273).

One thing the tests cannot do: let the automatic pull run while Gmail is connected. Once an address and a token are saved, the pull at startup signs in to the real `imap.gmail.com`, and a test would send a made-up address and token to Google. This happened in the first version of BB-49: its restart step logged `Email pull failed (login)` and the Settings card showed "needs reconnecting". BB-49 now sets `SYNC_INTERVAL_MINUTES` to 0, so nothing pulls on its own, and the pull is tested with a fake mail session in WB-277. What the timer does after a real connection is read from `src/node.ts` and is the first thing to watch in the owner's own run.
