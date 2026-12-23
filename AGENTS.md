# Instructions for coding agents (Codex and others)

Fluent is a phone-only, native-feeling PWA for learning advanced English expressions with spaced
repetition and pronunciation audio, plus an online-only admin at `/admin`, all served by one Cloudflare Worker.

## Read first

1. [`docs/done.md`](docs/done.md): the ten items every change meets, checked on every pull request, and how to merge.
2. [`docs/commandments.md`](docs/commandments.md): the reasons behind them, including the binding priority order and
   sustained performance rules. Look for existing code before writing new code. For performance or platform-specific
   work, read `docs/quality/performance-protocol.md` and `docs/quality/platform-optimisations.md`.
3. `docs/README.md` for which document wins when they disagree.
4. `docs/decisions/` for choices that override the specifications.
5. `docs/product/requirements.md` for what the app does and the quality bar, and `docs/product/contract.md` for the
   promises that must never stop being true and the tests that carry their IDs (`@C-STUDY-01`, decision 0514).
6. `docs/design/mockups/` (Day) and `docs/design/rendered/night/`: the UI must match these.
7. `docs/architecture/README.md` for how the code is organised and how it is checked.

## Layout

```
apps/learner     learner PWA (Svelte 5, TypeScript); src/sw is the service worker at /sw.js,
                 src/lib is grouped by context (study/, listen/, progress/, platform/ ...)
apps/admin       admin PWA under /admin
worker           Cloudflare Worker (src/ grouped by context: release/, sign-in/, mail/ ...) and D1 migrations
packages/shared  contracts and design tokens shared by all of the above
content          catalog CSV and the audio manifest
tools            catalog build, release assembly and publishing, audio generation, icons
tests            browser tests (browser/), helpers (support/) and frame timing (perf/) against a local Worker,
                 property tests (properties/) on generated cases
docs             specifications, decisions, design, operations, quality (regression register), backlog
.github          CI, Dependabot, pull request and issue templates
.githooks        pre-push check, installed by npm ci
TRASH            git-ignored; old material kept locally, never read or modify it
```

Each folder is one context; the tables in [`docs/architecture/README.md`](docs/architecture/README.md#code-layout)
say what each holds. The learner asks which browser or OS it runs on only through `apps/learner/src/lib/platform/`.

## Commands

```bash
npm ci                                   # also installs the pre-push hook
npm run dev -- --owner you@example.com   # local Worker with D1 and R2 on http://127.0.0.1:8787
npm run format                           # Prettier; format:check is what CI runs
npm run check                            # must report 0 errors and 0 warnings
npm run check:promises                   # must report nothing: a promise nobody waits for (0582)
npm run check:unused                     # must report nothing (knip)
npm test                                 # unit tests
npm run test:browser                     # every scenario in Chrome and Safari (tests/browser); starts npm run dev if needed
npm run test:browser -- tests/browser/study.spec.ts   # one area; add --project=chrome for one browser
npm run test:area                        # every journey of what this branch changed, as a pull request runs them (0511)
npm run test:catalog                     # every word of the published catalog fits, after a change in content/catalog (0512)
npm run check:done -- description.md     # a pull request description against docs/done.md, before opening it
npm run consolidate                      # after a batch: the quick checks, and what it left behind (0516)
npm run report:weekly                    # is it getting steadier: four numbers, failing tests, sizes, leftovers (0517)
npm run test:smoke                       # the journeys tagged @smoke, which every pull request runs too (about 2 minutes)
npm run test:light                       # between batches, core Chrome and Safari journeys with file restore
npm run check:staging                    # on the trusted Mac, verify both Chrome profiles without starting CI
npm run test:weekly                      # from clean main on the Mac, check staging and run the security review only
npm run test:full                        # from clean main, every check of the code; needs no site (0513)
npm run verify:staging                   # after a staging deploy, on the Mac: the security of what staging serves (0513)
npm run test:regressions                 # only the tests that keep fixed bugs fixed
npm run test:properties                  # the property tests alone, fixed seed (decision 0380); npm test runs them too
npm run test:soak -- --hours 48         # the property tests for hours with new seeds, locally; see build/soak/summary.md
npm run render:screens                   # every screen with a month of history, beside its mockup (dev with --audio-fixtures)
npm run render:link-preview              # the link preview image, after a change to the study card's look
npm run render:pix-qr                    # the Pix QR code, after a change to the Pix key (decision 0080)
npm run test:perf                        # frame pacing with a slowed CPU
npm run test:perf:sync                   # saving a long history to the account with a slowed CPU (decision 0114)
npm run test:network                     # requests, bytes and waits behind a stand-in Cloudflare edge (decision 0073)
npm run test:lighthouse                  # Lighthouse on a phone and installability, against npm run dev
npm run check:size                       # download size budgets (after npm run build)
npm run check:headers                    # security headers, against npm run dev
npm run check:code-scan                  # Semgrep security rules (needs: pipx install semgrep)
npm run check:pwa                        # pwa-check on the install manifest, launch images and worker, against npm run dev
npm run deploy -- --staging --note "..." # staging first (after npm run setup:cloudflare -- --staging)
npm run deploy -- --note "..."           # production: on main, green on GitHub, passed and verified on staging
npm run setup:promote                    # once: staging's Publish to production button runs that on GitHub (0081)
npm run check:parity                     # every difference between staging and production (decision 0077)
npm run check:site -- --url http://127.0.0.1:8787 --learner   # the outside check a deploy runs, against npm run dev
npm run email:test -- --to you@example.com --sender auth@fluent.example.com   # one sign-in email through Resend (0107)
```

## Rules that must not be broken

- Changes reach `main` only through a pull request with green CI (decision 0016). Agents work on a branch
  (`fix/…`, `feat/…`, `docs/…`, `chore/…`), never push to `main` and never merge while CI is red. Only one agent
  merges at a time, on top of the latest `main` (0510). A pull request runs quick checks, security, smoke and every
  journey of the areas it touches (0511). Run Light between batches. Before either site changes, the exact commit
  must have passed one complete Full run on main (0198, 0207). Keep the first failure and fix it by pull request.
- A bug fix starts with a test that reproduces the bug and fails without the fix. When a person could see the bug in
  the app, the test's name ends with the next ID from `docs/quality/regressions.md` as `(Rn)`, browser tests also get
  `{ tag: '@regression' }`, and the bug is added to that register. A fix to a test or a tool takes no ID (0510). Never delete or weaken a regression test to make a change pass.
- The installed learner opens and studies with no network. Never put a network request, authentication
  check or update check before the first card renders.
- The learner's progress is theirs alone (decisions 0114 and 0115). It goes to the server only as the learner's own
  batches of changes through `POST /api/v1/progress/sync`, which the account's own phones read and nothing else: no
  admin screen, endpoint, export or log may show a rating, a memory state or a note, and a private note is never
  sent to the editor. Automatic saving can be switched off and then sends nothing until Save now. Usage statistics
  are daily counts with no card or text (decision 0011); add a counter to `COUNTER_NOTES`
  (`packages/shared/src/usage-notes.ts`) with its meaning when you add one.
- A release reaches production only through staging (decision 0063): `npm run deploy` refuses a commit that is
  not on `main`, not green on GitHub with every journey, or not passed and verified on staging. Never work around it. Staging runs
  like production (decision 0077): a setting, secret or switch added to one site is added to the other (only staging
  holds `GITHUB_PROMOTE_TOKEN`, decision 0081).
- Published objects are immutable and content-addressed. Never overwrite bytes under an existing key; a
  change gets a new digest and a new URL. The learner HTML is the only mutable pointer.
- A new release becomes active only after every required object is verified, and only at a navigation.
- Card IDs in `content/catalog/` never change.
- Cost ceiling (decision 0019): the R2 bucket is never public, and a request reads R2 at most twice and never
  writes to it outside publishing. `worker/src/release/objects.test.ts` guards it.
- The server works in UTC (decision 0015): timestamps are epoch milliseconds, days are UTC `YYYY-MM-DD` from
  `utcDay` in `@fluent/shared/time`, schedules are UTC, and the admin shows UTC. Only the learner app uses local
  time, for the learner's study day and the dates it shows.
- Swipe motion writes only `transform`, `opacity` and CSS variables during a drag. No layout work per frame.
- Every swipe has an equivalent button on the card and a key; Undo always works. Swipes go through
  the learner's swipe layout (`lib/study/gestures.ts`); never hard-code a direction to an action.
- User-facing copy lives in `apps/learner/src/lib/i18n/strings.ts` (English, the source of every key) and beside it in
  `strings-pt-br.ts`, `strings-es.ts` and `strings-fr.ts`, each loaded only for its own language (decision 0083).
  Every key in all four, written naturally, not word for word. Keep terms consistent across screens. The one
  sentence the service worker shows on its own (no connection before the first setup) is in `src/sw/offline-page.ts`,
  in the same four languages.
- Write copy and documentation in plain language. Do not use em dashes.

## Naming

| Thing | Convention | Examples |
| --- | --- | --- |
| Folders, scripts, TypeScript modules | kebab-case; `.svelte.ts` when the module holds runes | `edge-back.ts`, `usage-store.ts`, `study.svelte.ts` |
| Svelte components and screens | PascalCase, named after what the learner sees | `ListenPlayer.svelte`, `SwipeGuide.svelte`, `SignInCode.svelte` |
| Functions and variables | camelCase verbs for actions, nouns for values | `addPersonal()`, `uploadIfDue()`, `shownFace` |
| Types and classes | PascalCase nouns | `PersonalExpression`, `UsageDay`, `SwipeLayout` |
| Constants | UPPER_SNAKE_CASE | `DEFAULT_LAYOUT`, `USAGE_UPLOAD_INTERVAL_MS` |
| Units in names | suffix | `activeMs`, `storageMb`, `maxInterval` (days, documented) |
| D1 tables and columns | plural snake_case tables, snake_case columns; indexes `<table>_by_<columns>` | `usage_days`, `otp_challenges_by_email` |
| Sign-in events | `area.event`, lower camel inside, listed in `SECURITY_EVENTS` | `code.sentNew`, `code.refusedByCheck` |
| Browser tests | `tests/browser/<area>.spec.ts`, one per section of the requirements; test names say what a person sees; a core path a pull request must prove ends its title in `@smoke`; a test that proves a promise carries its ID, `@C-AREA-NN` | `sign-in.spec.ts` |
| Migrations | `NNNN_what_it_adds.sql`, never edited after release | `0002_usage_statistics.sql` |
| API paths | `/api/v1/<resource>[/<id>][/<action>]`, kebab-case | `/api/v1/admin/sign-in-codes` |
| Routes | path segments match the screen; route names match the path | `/settings/swipe-guide` is `swipe-guide` |
| Usage counters | `area.event`, lower camel inside | `study.reveal`, `frames.swipe.slow` |
| String keys | camelCase, the English wording in short | `swipeGuide`, `shareUsageBody` |
| Decision records | `NNNN-short-title.md` | `0012-gestures.md` |

Use the terms in `docs/product/requirements.md` (card, personal expression, rating, hide, daily plan, swipe
layout, release, usage statistics) the same way in code, copy and docs. The Library filter label is "Mine".
For accounts: sign up, block and unblock (status `blocked`), sign-up (open or paused: the red button under
Overview), human check (Cloudflare Turnstile), daily cap.

## Before you finish a change

Check it against [`docs/done.md`](docs/done.md). Run `npm run format`, `npm run check`, `npm run check:unused` and
`npm test` (the pre-push hook runs them too). For UI or service-worker changes also run `npm run test:area` and
`npm run test:smoke` (not the whole suite), run `npm run render:screens` and look at
`docs/design/rendered/compare/` (mockup beside render); after a change to the study card's look, run
`npm run render:link-preview` and commit the image. Open a pull request with the template filled in.
