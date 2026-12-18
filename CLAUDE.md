# Instructions for Claude in this project

A personal expense tracker that fills itself from bank transaction emails. One user. The owner is a developer who uses this project to learn, so the code must be something they can maintain by hand.

## Read first

- `docs/01-rancangan.md`: architecture, phases, what is deliberately not built.
- `docs/03-pedoman-desain.md`: system and UI rules.
- `docs/07-rencana-lokal.md`: current direction, the local version with Docker.
- `CONTRIBUTING.md`: code conventions, branches, commits, rules for anonymizing fixtures. These apply to Claude too.
- `DESIGN.md`: visual direction. If this file does not exist yet, all UI is a draft and must be labelled as one.

## Skills

Antislop mode: during.

- Any UI work: load `antislop:antislop`, `antislop:antislop-ui`, `antislop:antislop-human`. For responsive layout, add `antislop:antislop-layoutmobile`.
- Writing text for people (UI, error messages, README, documents): load `antislop:antislop-copywriting`.
- Tidying code comments: `antislop:antislop-code`.
- Run the Delivery Gate before declaring UI work done, and include its report.

## How to work

- Plan first, wait for approval, then do the work. One phase at a time.
- Explain new terms when they first appear, and add them to `docs/02-glosarium.md`.
- At the end of every session, add an entry to `privat/jurnal.md` (the owner's notes, not in git): what was done, decisions and their reasons, what has not been verified. Do not fill in the "Yang saya pahami sekarang" ("What I understand now") section; that belongs to the owner.
- Choose the solution with the fewest files that is easiest to read. Do not add dependencies, abstractions, or tools unless asked. If in doubt, ask.
- Do not work on anything in the "Deliberately not built" list without approval.

## Code rules

- Money: integer rupiah. Time: store UTC, show WIB.
- Raw emails are stored before they are parsed. Ingest is idempotent through `message_id`.
- One bank, one file in `src/parsers/`. A parser is a pure function: take an email, return a transaction or `null`. No database access, no network access.
- Every parser has tests with fixtures in `test/fixtures/`.
- Emails that fail to parse must be visible on the Review screen. No empty `catch`.
- The schema changes only through files in `migrations/`.

## Personal data

- Fixtures must already be anonymized. If you find an account number, name, or balance in the repo that looks real, stop and tell the owner.
- Do not write secrets to any file that goes into git.
- Do not make up numbers, transactions, or example merchants for the UI. Use an empty state or a clearly labelled placeholder.

## Language

Documents, the README, the glossary, and UI text are in English. Variable and function names are in English. Code comments may still be in Indonesian until they are translated. The owner's private journal `privat/jurnal.md` stays in whatever language the owner writes it in.
