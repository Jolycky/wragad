# How to contribute

Wragad records expenses from bank transaction emails. The project is small and maintained by one person, so the rules exist to keep the code readable and maintainable by hand.

Document status: first draft, 6 December 2026. The repo is not public yet.

## Before you start

- **Small fixes** (typos, obvious bugs): open a pull request directly.
- **A new bank parser, a feature, or a schema change**: open an issue first. Describe the problem, not only the solution. Wait for a reply before writing code, so your work is not wasted.
- Read the "Deliberately not built" section in [docs/01-rancangan.md](docs/01-rancangan.md). A proposal that is on that list will most likely be rejected.

## Personal data: rules that are not negotiable

This project works with bank emails. One fixture that slips through without being anonymized means someone's financial data is exposed forever in the git history.

- Never paste a real email into an issue, pull request, or commit.
- Fixtures in `test/fixtures/` must be anonymized before they are committed.
- Real emails for your own experiments go in `test/fixtures/asli/`. That folder is not in git.
- Do not write secrets (Google client secrets, tokens, API keys) to files that go into git.

What gets replaced when anonymizing a fixture:

| Data | Replaced with |
|---|---|
| People's names | `NAMA PENGIRIM`, `NAMA PENERIMA` |
| Account, card, and phone numbers | Substitute digits with the same length and the same asterisk pattern |
| Email addresses | `pemilik@example.com` |
| Balances and amounts | Other numbers in the same format (dots, commas, `Rp`) |
| Reference numbers | Substitute characters with the same length |
| Message-ID and recipient headers | Made-up values |

What must not change: the HTML structure, labels, line order, and date format. Parsers are tested against that shape.

A pull request that contains data that looks real is closed without being merged, and its branch must be deleted.

## Code conventions

- Money is stored as an integer number of rupiah. No fractions.
- Time is stored in UTC and shown in WIB.
- Raw emails are stored first, then parsed. Ingest is idempotent through `message_id`.
- One provider, one file in `src/parsers/`.
- A parser is a pure function: it takes an email and returns a transaction or `null`. No database access, no network access.
- Every parser has tests with fixtures.
- Emails that fail to parse must be visible on the Review screen. No empty `catch`.
- The schema changes only through a new file in `migrations/`. Migration files that are already merged are not edited.
- Do not add dependencies without discussing them in an issue.
- Variable and function names are in English. Documents and UI text are in English. Code comments may still be in Indonesian until they are translated.
- Comments explain why, not repeat what the code already says.

UI rules are in [docs/03-pedoman-desain.md](docs/03-pedoman-desain.md).

## Branches

This project uses GitHub Flow: one main branch and short-lived working branches.

- `main` can always be run. Nobody commits directly to `main`, including the owner.
- Each piece of work is done on its own branch, branched from `main`, and merged through a pull request.
- There is no `develop` branch and no release branches. Releases are marked with tags.

Branch names: `type/short-summary`, lowercase, words separated by hyphens.

| Prefix | For | Example |
|---|---|---|
| `feat/` | New feature | `feat/manual-entry` |
| `parser/` | New parser or parser change | `parser/seabank` |
| `fix/` | Bug fix | `fix/duplicate-ingest` |
| `docs/` | Documents only | `docs/install-guide` |
| `chore/` | Tooling, dependencies, configuration | `chore/docker-compose` |

## Commit messages

The form is `type: summary`, with the same types as the branch prefixes plus `test`. The summary is written in English (commits before 18 December 2026 are in Indonesian), in the imperative, without a period, at most 72 characters.

```
parser: add SeaBank parser for outgoing transfers
fix: reject emails with an empty message_id
docs: explain how to create a Google OAuth client
```

If the reason is not clear from the summary, write it in the commit body after one blank line.

## Pull requests

- One pull request, one thing. A new parser and an unrelated bug fix are separate.
- The title uses the same form as a commit message.
- The description answers three things: what changed, why, and how you tested it.
- `npm run lint`, `npm run typecheck`, and `npm test` must pass. CI runs all three on every pull request.
- Behavior changes include tests. Give them the next number (`WB-` or `BB-`) and add their row to `docs/08-kasus-uji.md`.
- Built-in providers are changed in `DEFAULT_PROVIDERS` in `src/providers.ts`, not through branching in the code.
- UI changes include screenshots in light and dark mode.
- Behavior changes also update the documents that mention that behavior.
- Pull requests are squash merged, so one pull request becomes one commit on `main`. The branch is deleted after merging.

Checklist for a new parser:

- [ ] One file in `src/parsers/`, with no database or network access
- [ ] The sender is recognized by domain, not by full address
- [ ] Accepted subjects are written as an allowlist
- [ ] Fixtures are anonymized according to the table above
- [ ] There is a test for each subject in the allowlist, and one test for an email that must be rejected
- [ ] The provider is added to the table in `docs/05-strategi-parser.md`

## Versions

Versions follow semver and are marked with the tags `v0.1.0`, `v0.2.0`, and so on. While still at `0.x`, the schema and configuration may change between versions, and the changes are written in the release notes.

## Reporting security vulnerabilities

Do not open a public issue for a security vulnerability. Use the "Report a vulnerability" button in the repo's Security tab, so the report is only readable by maintainers until there is a fix.

## Conduct

Discuss the code, not the person. Beginner questions are welcome. Maintainers may close a discussion that turns into personal attacks.

## License

Wragad is licensed under AGPL-3.0, see [LICENSE](LICENSE). What it means for you:

- You are free to use, change, and share Wragad.
- If you share your changed version, or run it as a service that other people use over a network, you must open the changed code under the same license.
- Using it yourself on your own computer does not require anything.

By sending a pull request, you agree that your contribution is licensed under the same terms. There is no extra agreement to sign. New dependencies must have a license compatible with AGPL-3.0, for example MIT, BSD, or Apache-2.0.
