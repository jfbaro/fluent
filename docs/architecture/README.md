# Architecture

How the code implements the specifications. Normative behaviour is in the
[Cache, offline-first and release specification](cache-offline-release-spec.md) as amended by the
[decisions](../decisions/README.md).

See [system diagrams](system-diagrams.md) for the running system and proposed changes. Update both views with the code under [rule 19](../commandments.md#4-structure) and [0156](../decisions/0156-architecture-diagrams-stay-current.md).

See [Fluent as a progressive web app](pwa.md) for every PWA optimisation and limit in one place, with the decision
that owns each.

See [invitations](invitations.md) for admission, offline sharing, reservations, daily awards and Admin seat controls.

## Components

| Folder | What it is | Runs on |
| --- | --- | --- |
| `apps/learner` | Learner PWA, phone only. Svelte 5, TypeScript, Vite. FSRS-6 via `ts-fsrs`. IndexedDB for all study data. | The learner's phone |
| `apps/learner/src/sw` | Learner service worker, served at the stable URL `/sw.js` | The learner's phone |
| `apps/admin` | Admin PWA at `/admin`, for a computer first and fine on a phone, online only ([0062](../decisions/0062-the-admin-looks-like-fluent.md), [0078](../decisions/0078-the-admin-lines-up-and-says-failures-in-words.md)) | Any browser |
| `worker` | One Worker per site with a SQLite Durable Object class for private sessions and progress | Cloudflare Workers |
| `worker/migrations` | D1 schema: accounts, legacy sessions, codes, passkeys, submissions, publications, audit, Admin's daily totals, encrypted mail, invitation and alert state, retained counts and frozen progress during migration ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)) | Cloudflare D1 |
| `packages/shared` | Contracts shared by all three: release manifest, content shards, API types, usage statistics format, security headers, design tokens; base styles, text fitting, punctuation and the components both apps use | Build time |
| `tools/catalog` | Catalog CSV to content-addressed text shards | Developer machine |
| `tools/release` | Release assembly, publishing, deployment to staging and production with its gate and outside check, local development | Developer machine |
| `tools/audio` | Recording (Google Chirp 3 HD, or ElevenLabs later), the Whisper check of every clip, app audio mastering | Owner's Mac |
| `tools/design` | App icon PNGs from the SVG sources, and the admin's copies; the Pix QR code | Developer machine |
| `tests` | Browser tests (`browser/`), shared helpers (`support/`) and frame timing (`perf/`) against a local Worker | Developer machine and CI |

## Code layout

Each folder holds one context. Shared contracts live in `packages/shared`, and code that depends on a browser or an
operating system lives in `lib/platform/` (learner) behind capability checks, with every adaptation registered in
the [platform register](../quality/platform-optimisations.md). A module's first comment says what it is for.

| Learner `apps/learner/src/lib/` | Holds |
| --- | --- |
| top level | The app shell: boot and account (`app.svelte.ts`), API calls, router, settings, the address, share, reminders, support and small helpers (`motion`, `overflow`, `seeded`, `load-once`, `local-day`) |
| `study/` | The study session, its writes, FSRS scheduling, level, new-card choice, the card's swipe, turn and gestures, the gesture demonstration, catalog content |
| `listen/` | Listen's selection, pass, script, timeline, recordings, media, player, lock screen and sounds |
| `progress/` | Progress metrics, the learner profile, progress sync (log, merge, engine, status), backup and its offer |
| `sign-in/` | Sign-in messages, the code field and keyboard clearance, the code request, signing in with a passkey, staying signed in |
| `storage/` | IndexedDB (`idb.ts`, the account database `db.ts`), small localStorage records, the phone's prompt state |
| `platform/` | Which phone and browser, Add to Home Screen, edge swipe back, haptics, idle work |
| `usage/` | Usage statistics, their store, faults, frame pacing, tap response, the last run, sessions, issue reports |
| `i18n/` | The four string files, language choice and on-demand translations |
| `release/` | The service worker's client and protocol, keeping an open app current, Check for updates |
| `library/` | The Library's memory, row heights and the expression being added |

| Worker `worker/src/` | Holds |
| --- | --- |
| top level | `index.ts` (routing and the scheduled jobs), `env.ts`, HTTP helpers and security headers, crypto, the privacy and support pages, submissions |
| `admin/` | The admin router (`admin.ts`), people (`people.ts`), sign-up and its settings (`settings.ts`), and the lists in pages (`admin-lists.ts`, `admin-pages.ts`, [0401](../decisions/0401-admin-lists-in-pages.md)) |
| `release/` | Immutable objects, publication, the learner page at the edge, the recording pass, Publish to production and GitHub |
| `sign-in/` | Email codes, Google, passkeys, sessions, abuse protection, invitations, the request's language |
| `mail/` | The mail queue, its sealed envelopes, Resend and the email templates |
| `learner-store/` | The per-account SQLite Durable Object, its client and its sessions |
| `progress/` | Progress sync, the checkpoint and the move from D1 |
| `usage/` | Usage statistics in each learner's store and the tally that adds them up, issue reports, Admin counts, Health, issue attempts, return rates |
| `operations/` | Alerts, the daily cleanup, the ten-minute maintenance run, High load mode, the audit trail |
| `reminders/` | Study reminders and Web Push |

| Admin `apps/admin/src/lib/` | Holds |
| --- | --- |
| top level | The shell: API calls, the session, sections and screens, errors, feedback, wording and formatting; the modules of contexts with fewer than three (People, roles, catalog, Publish to production, invitation copy) |
| `sign-in/` | Overview's sign-up switch, daily cap and sign-in activity |
| `usage/` | Usage and Health views, the chart's days and the usage export |

## Storage

Each site has its own bindings. The names below use production as the example.
The [system diagrams](system-diagrams.md) show access and cleanup. The learner does
not send private progress to Admin, the editor, usage reports or Analytics Engine.

| Store | Holds | Never holds |
| --- | --- | --- |
| Worker Static Assets `ASSETS` | Stable `/sw.js`, Admin including `/admin/alerts.js`, the privacy policy in each language and supporting static files | Private account data |
| R2 `OBJECTS` (`fluent-objects`) | Immutable HTML templates, release manifests, code, text shards and clips with digest metadata; private source maps under `maps/` that only Admin reads (0484) | Personal data |
| Workers Cache | Eligible public assets, content and release manifests; the learner page per variant until a publication purges it (0306) | API responses, recordings and `/sw.js` |
| Cache API `fluent-audio-v1` | Whole recordings after authorisation. Every access first checks the pass or session. | Session cookies |
| D1 `DB` (`fluent-core`) | Accounts, roles, legacy sessions, code challenges, encrypted pending mail, permits, limits, invitations, visits, settings, push endpoints, alerts, Ko-fi tips, submissions, publications and audit. Frozen progress stays at least 30 days after verified transfer. | Supporter emails or a copy of new private saves |
| D1 reporting tables | Security events, issue attempts, anonymous daily totals, each person's study days counted and latest report day, how far the tally's slices reach, cleanup runs and snapshot digests | Phones' reports (0570; those of people not back since the move stay until 31 days old), private notes or individual review events |
| Workers Analytics Engine `ADMIN_ANALYTICS` | Anonymous totals for one site, including timing buckets and return counts by UTC sign-up date | Accounts, emails, install IDs, fault details, private progress and notes |
| SQLite Durable Object `LearnerStore` via `LEARNERS` | One account’s saved batches, checkpoint, upload limit, sessions (0235), its phones' usage reports of 31 days (0570) and, on staging, its latest request to start as new (0402) | Other accounts or admin reports |
| SQLite Durable Object `UsageTally` via `USAGE_TALLY` | Changes to Admin's totals waiting for D1, usually under ten minutes, each with an account id, and the last number taken from each account (0570) | Reports, emails, progress |
| Phone: Cache Storage | Verified immutable objects (`fluent-assets-v1`) and committed HTML snapshots (`fluent-html-v1`) | API responses |
| Phone: IndexedDB `fluent-release` | Active, previous and candidate snapshot pointers, verification records, client pins | Study data |
| Phone: IndexedDB `fluent-shell` | Last account for offline launch | Review history |
| Phone: IndexedDB `fluent-user-<account>` | Card memory states, review events, daily plan, snapshots, personal expressions, outbox, sync state, saved invitations and settings | Anything from other accounts |
| Phone: IndexedDB `fluent-usage` | Daily usage summaries per account with local and confirmed revisions, install ID, upload schedule, the service worker's faults until the app counts them, the owner's fault-details switch | Card IDs, text, answers, error messages |

The page also uses localStorage for small records including pending issue taps,
last-run recovery and a usage flush when hidden. Separate storage at a new
origin needs sign-in and restore or an explicit file import.

## Release flow

[Publication](system-diagrams.md#release-checks-and-publication) requires a green first
Full run for the exact commit before either site changes, and production a green check of what
staging serves ([0513](../decisions/0513-verify-the-code-verify-staging.md)). The diagram below abbreviates
the publish paths. All start with `/api/v1`. Staging and production each have a private bucket.

```text
npm run build
  content shards ─┐
  learner bundle ─┼─> assemble-release ─> build/release/objects/<key>   (create once or verify identical bytes)
  icons, install  ─┘                     release.json                    (HTML key, manifest key, object list)
npm run deploy -- --staging
  wrangler deploy (Worker code, /sw.js, /admin)
  publish: POST /publish/missing ─> PUT missing objects ─> POST /publish/commit (verifies, then generation + 1)
npm run verify:staging  (both accounts and the public headers, for that generation)
npm run deploy  (on the Mac, or on GitHub from staging's Publish to production, decision 0081)
  wrangler deploy (Worker code, /sw.js, /admin)
  copy staging's release: GET staging's objects ─> PUT the ones production lacks ─> POST /publish/commit
```

The Worker verifies that the HTML and manifest exist, that the HTML points at that manifest, that the
manifest digest matches its key and that every required object is stored with the declared digest. Only
then does it insert the next generation. A rollback republishes an older HTML object as a newer generation.

The [catalog build](../decisions/0461-compiled-catalog.md) sets the punctuation in all four languages,
finds the emphasized phrase in each English example and sorts the Library. It keeps the cards in
editorial order and publishes the Library order as a list of positions. Personal expressions stay on
the phone and use the same rules for search and ordering.

## On the phone

1. **Launch.** The service worker answers the navigation with the committed HTML snapshot and the same security
   headers and Content Security Policy the Worker sends (`packages/shared/src/security.ts`). No network wait.
2. **Boot.** The page loads its own release manifest (from its HTML), the English catalog and the audio
   index from Cache Storage, opens the account database and shows the first card. An old `mine` store
   becomes `personal` in one offline transaction ([0220](../decisions/0220-upgrade-personal-expressions.md)).
3. **After the first card.** The page acknowledges a healthy boot (Sign in on screen counts too), asks for an update
   check, flushes the
   submission outbox, requests persistent storage, records launch time, prepares search keys in idle time
   and, if due, uploads usage statistics.
4. **Update.** A new publication is staged under its own snapshot key; only missing objects are downloaded
   and verified. The next launch commits it in one IndexedDB transaction. Two unacknowledged boots roll back
   to the previous healthy snapshot. The page also asks for a check when it comes back to the front or online, and
   loads itself again to take a ready release when the learner comes back to the study card after five minutes away
   (`lib/release/release-watch.ts`, [0055](../decisions/0055-updates-reach-an-app-left-open.md)).
5. **Audio.** After every card change the page asks for the current, next and remaining batch clips (0148) at priorities
   0, 1 and 2. Full library uses priority 4: Study's recordings in library packs, up to 16 at once, each split back into its recordings (0351), and the rest in a sliding window of up to 128 (0350). The longer forecast uses priority 5 after setup (0226).
6. **Cleanup.** After a healthy boot, objects not reachable from the active, previous, candidate or
   live-pinned releases are deleted.
7. **Listen** ([0050](../decisions/0050-listen-on-the-phone.md), [0051](../decisions/0051-listen-plays-one-recording.md),
   [0071](../decisions/0071-listen-plays-one-long-playlist.md),
   [0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md),
   [0533](../decisions/0533-listen-opens-on-the-player.md)). The Listen tab reads local
   reviews when it opens to check eligibility (`lib/listen/listen-entry.ts`, which also holds the one `<audio>` element,
   so a tap on the tab can unlock it). Listen's screen and player load on demand, in one file. Pure modules choose the misses and the catalog order (`listen-selection.ts`), rebuild a pass from its saved
   place (`listen-pass.ts`), write the script of
   a block (`listen-script.ts`) and place it in time (`listen-timeline.ts`); `listen-media.ts` fetches, verifies and
   decodes clips and joins them into one WAV; `listen-recordings.ts` keeps the indexes, decodes what the blocks
   around the playing one need and downloads ahead; `listen-player.svelte.ts` plays block after block through one
   `<audio>` element and the Media Session. Listen indexes and clips are optional release objects, kept by cleanup while their release is.

## Spec coverage

| Cache spec | Where |
| --- | --- |
| 3 Resource model and headers | `worker/src/index.ts`, `http.ts` (`edgePolicy`), `objects.ts`, `learner-page.ts` |
| 3.2 Content addressing | `tools/catalog/build-content.mjs`, `tools/release/assemble-release.mjs`, Vite file names and the import check in `tools/release/learner-scripts.mjs` |
| 4 Manifests | `packages/shared/src/release.ts` |
| 5 Local storage | `apps/learner/src/lib/storage/db.ts`, `sw/records.ts`, `sw/release-files.ts` |
| 6 Startup and routing | `sw/service-worker.ts` (`navigate`, `immutable`) |
| 6.2 Range requests | `sw/service-worker.ts` (`sliceRange`), `worker/src/release/objects.ts` |
| 7 Atomic promotion, health, rollback | `sw/service-worker.ts` (`discover`, `stage`, `promote`, `rollback`, `acknowledge`) |
| 8 Publish and rollback | `tools/release/publish.mjs`, `worker/src/release/publication.ts`; staging first: `tools/release/deploy.mjs`, `release-gate.mjs`, `check-site.mjs` ([0063](../decisions/0063-staging-before-production.md)); production copies staging's release: `copy-release.mjs`, `.github/workflows/promote.yml`, `worker/src/release/promotion.ts` ([0081](../decisions/0081-publish-to-production-from-staging.md)) |
| 9 Smart and full downloads | `sw/downloads.ts` (the queue, `startBulk`, `startSmart`), `apps/learner/src/lib/app.svelte.ts` (`prefetch`) |
| 10 Storage and GC | `sw/service-worker.ts` (`collectGarbage`) |
| 11 Recovery, privacy | stable `/sw.js`, `apps/learner/src/lib/progress/backup.ts`, decisions 0114, 0115 and 0233 to 0235 |

## Learner study engine

- `lib/study/scheduler.ts`: FSRS-6 with defaults of 90% retention and a 365-day maximum, one learning and one relearning step of 10
  minutes; the next card never waits for a step (decision 0057). Daily plan: due work first, then new cards up to
  the daily limit, capped at 100. `pickNext` serves the round first, then the cards missed today, spaced by
  `returnGap`, shuffled and at most `maxShowsPerDay` times; `countProgress` counts answered cards and those coming
  back (decision 0070). Both read today's ratings in order.
- `lib/study/level.ts`: the learner's level (decision 0082), an online Elo / 1PL IRT rating moved only by a card's first
  answer: placement from the top with large steps, smaller ones later, a five-card window a week after the last
  calibration, and the level worked out again from the saved ratings when none is saved.
- `lib/study/new-card-choice.ts`: which catalog cards come new (decision 0082): a band drawn from a bell on the level
  (Basic only when the learner has switched it on, decision 0485), then the next card of that band in the learner's own order (shuffled by a hash of the
  account and card id, priority first, categories spread, decision 0070), the nearest band when one runs out, and
  general cards only while placing. Voluntary rounds can use other topics, never Basic cards while Basic is off.
  Learn 10 more stays available when new cards remain. Only automatic rounds need room
  across the next seven days (0148). `lib/seeded.ts` holds the seeded hash both this and the scheduler use.
- `lib/study/study.svelte.ts`: one rating writes the card state, the review event and, for a first answer, the level in a
  single transaction, and then chooses again the plan's new cards not yet shown.
  Undo restores the previous state, face and counts. Hiding never creates a review event. It keeps today's
  ratings in order for the scheduler.
- `lib/study/round-end.svelte.ts`: what the end of a round adds under its summary (`components/RoundSummary.svelte`): two
  notes, and at most one offer in a visit, in the order sign in again, Home Screen, backup, invitation to share.
- `lib/study/swipe.ts`: one pointer path for touch and mouse, with axis lock, velocity and distance thresholds, a
  return to rest on an ambiguous or reversed drag, and an action on release through the swipe layout on either face.
  Drag frames change only the card's transform, opacity and CSS variables; nothing scrolls it (0470). The reading
  area takes vertical drags only when the text needs to scroll (0424).
- `lib/study/card-turn.ts`: the coin turn between the faces (decisions 0021, 0059 and 0127, also used by the welcome's
  card through `turnInPlace`), the slide that takes a rated card away, the next card rising in and Undo sliding it
  back (decision 0072), and their Reduce Motion fades.
- `lib/study/gestures.ts`: four actions assigned once each to left, right, up and down. Choosing an action
  swaps it with its previous assignment on this phone (0130).
- `lib/motion.ts`: easing and duration for animations run from script, equal to the CSS motion tokens.
- `lib/platform/edge-back.ts`: edge swipe back in the installed iPhone app. `App.svelte` renders the previous screen under
  the dragged one and finishes the normal pop transition from the release point.
- `lib/platform/haptics.ts`: one tick at the commit distance (Vibration API, or the iOS switch haptic).
- Keyboard: Space or Enter turns the card; 1 Missed it, 2 Knew it, 3 Mastered, H hides, Z undoes. Keys follow ratings, not
  the swipe layout.

#### Daily choices (0148, 0340)

```mermaid
flowchart LR
  Daily[Daily goal] --> Plan[Regular new cards]
  Topics[Selected topics] --> Plan
  Topics --> Listen[Listen after missed expressions]
  Extra[Learn 10 more] --> Selected{Any left in these topics?}
  Selected -->|Yes| Here[Keep the chosen topics]
  Selected -->|No| Other[Look in other topics]
```

#### Studying in layers (0423, 0424, 0470)

```mermaid
flowchart LR
  Drag[Move the live card] --> Release{Valid release?}
  Release -->|No| Rest[Same card]
  Release -->|Yes| Leave[Start exit and save locally]
  Button[Button or key] --> Leave
  Leave -->|Failed or declined| Rest
  Leave -->|Saved| Next[Show the scheduled card, rising from the stack]
  Next --> Finish[Remove the inert face when its slide ends]
```

The next card comes up opaque from where the blank card beneath lies (0470). Reduce Motion uses a fade. A late save
needs no copy of a card that already left.

#### Swipe feedback (0111, 0149, 0342)

```mermaid
flowchart LR
  Save[Save rating] --> Flight{Show the flight?}
  Flight -->|Yes| Wait[Keep the previous count until the dot arrives]
  Wait --> Count[Change the number once]
  Flight -->|No| Count
  Count --> Bump[Keep the same stacking context as the count settles]
```

#### Repeating the gestures (0290, 0338)

```mermaid
flowchart LR
  Menu[Study actions] --> Card{Card in view?}
  Card -->|No| Guide[Swipe guide]
  Card -->|Yes| Front[Show its front]
  Guide -->|Card available| Front
  Front --> Settled[Wait for this card to settle]
  Settled --> Play[Show gestures without rating]
```

## Usage statistics (0011, 0237 and 0570)

```text
Settings › Report an issue ──localStorage──> POST /api/v1/issue-attempts ──> D1 issue_attempts ──> Admin › Health (0150)
                       Send report ──────> POST /api/v1/issue-reports ───> D1 issue_attempts ──> Admin › Health (0462)
first of each fault a day ──fault-reports.ts, localStorage──> POST /api/v1/fault-reports ──> D1 fault_reports, 7 days
                           (stack places, cleaned message, last 20 counters) ──> Admin › Health › Examples (0481)

screens, study, audio, swipe, error categories ──count()──> usage.ts (no messages or stacks in the day)
crashes, failed launches, saves, audio, worker ──fault()──┘ (kind, one-word name, place in Fluent's own code, release)
                                             │ every 2 s, or localStorage when the page hides
                                             ▼
                               usage-store.ts: IndexedDB fluent-usage, one record per account and day
                                             │ about once per 24 h; within the hour for a fault; page or service worker
                                             ▼
               POST /api/v1/usage ──sanitizeDay (fixed labels from counts)──> the account's LearnerStore (highest revision per install, day)
                                             │ what changed, numbered, until confirmed
                                             ▼
                               UsageTally: adds up hundreds of changes, one slice at a time, each once
                                             │
                                             ▼
                      D1 anonymous counts ──> scheduled snapshots in Workers Analytics Engine
                      Verified SQL results + later D1 changes ──> Overview, Usage and Coming back
                      D1 ──> stopped list; D1 and each person's store ──> named learner pages and export (pages of 50 people)
                      D1 day groups ──> GET /api/v1/admin/health ──> Admin › Health (faults by release, browser and system; storage)
```

The [Admin read path](system-diagrams.md#admin-totals) checks the digest and
change flags together. A timeout or incomplete snapshot falls back to the same small D1
groups. The most recent session date answers each return threshold. UTC dates determine
when a learner enters its denominator. A phone's latest reported settings count once.

Faults (decision 0116): `lib/usage/faults.ts` keeps an error's one-word name and the first place in Fluent's own scripts
its stack names; `lib/usage/last-run.ts` keeps a small record in localStorage that tells the next launch whether the last
one crashed on screen or never showed its first screen; the service worker keeps its own faults in `fluent-usage`
for the app to count. `worker/src/operations/alerts.ts` adds the site’s incident list from settings. `worker/src/usage/health.ts` builds the Health report from one `health` group a day and each phone's latest labels in `admin_counts` (migration 0016, [0400](../decisions/0400-health-from-day-totals.md)), `cleanup_runs` and `issue_attempts`. It never reads a phone report.
Reminders go every minute ([0572](../decisions/0572-reminders-every-minute.md)), apart from the ten-minute upkeep. Daily cleanup starts from 06:00 UTC, and [0236](../decisions/0236-daily-cleanup.md) sets each cutoff. A day's totals need no closing: deleting a report no longer changes them (0570).

`lib/usage/frames.ts` measures frame pacing during swipes, screen changes and library scroll with a
requestAnimationFrame loop; the refresh rate is estimated per motion (60, 90 or 120 Hz).

## Checks

Local browser tests with a new database ([0218](../decisions/0218-browser-start.md))

```text
Worker starts → sign-in API available → first local release committed → GET / succeeds → first browser journey
Local code request → Worker log → exact address match → code and language for the test
Network test → local HTTP/2 edge → path and query only → fixed loopback Worker
Update rehearsal → base checkout’s local keys → same signed-in phone after the update
```

Pull requests run the first six checks, the size budgets, security, the smoke journeys and
[every journey of the areas they touch](../decisions/0511-journeys-of-the-area.md) in Chrome and Safari. The job Done
reads each description against the [rule of done](../done.md).
Use [Light between batches and Full before publishing](../operations/deploy.md#testing-between-batches-and-before-release).
See the [journey inventory](../operations/test-coverage.md) for remaining device checks.
The [Mac command](../decisions/0488-staging-browser-checks.md) keeps both staging profiles local. [Verify staging](../decisions/0513-verify-the-code-verify-staging.md) and [Weekly security](../decisions/0432-weekly-security.md) require the [staging security check](../operations/deploy.md#security-scope-and-cloudflare-waf).
The job runs separately from the repository scans and has no deployment permissions. The Monday review uses [separate staging sessions](../decisions/0489-weekly-staging-sessions.md) set up with `npm run setup:weekly -- learner` or `npm run setup:weekly -- admin`.

| Command | What it proves |
| --- | --- |
| `npm run format:check` | Code is formatted by Prettier (Markdown and content are not) |
| `npm run check` | Type and Svelte checks with zero errors and zero warnings |
| `npm run check:promises` | Every promise in the apps, the Worker, the tests and the tools is waited for, or marked `void` ([0582](../decisions/0582-no-forgotten-promises.md)) |
| `npm run check:unused` | No unused files, exports or dependencies (knip) |
| `npm test` | Unit tests: 100 days of interrupted, simultaneous and repeated cleanup, scheduler, progress, highlight, typography, release manifest, catalog build, usage format and store, swipe layout, frame pacing, backup, progress sync (the Worker's checks, several phones, when rounds run), sign-in emails, protection, UTC days, the regression register, and the property tests of `tests/properties` from a fixed seed ([0380](../decisions/0380-property-tests.md)) |
| `npm run test:properties` | Only the property tests: rules of progress sync, studying, Listen, text, library files, the release gate and invitations, each checked on generated cases ([0380](../decisions/0380-property-tests.md)) |
| `npm run test:soak` | The property tests round after round with a new seed each, for 48 hours unless `--hours` says otherwise, on this machine only; results and replay commands in `build/soak/summary.md` ([0380](../decisions/0380-property-tests.md)) |
| `npm run build` | A full production build |
| `npm run test:browser` | Browser scenarios in Chromium and WebKit with phone profiles. See the coverage inventory for device gaps |
| `npm run test:smoke` | The browser tests tagged `@smoke`: the core paths a pull request must prove, in about 2 minutes |
| `npm run test:area` | Every journey of what this branch changed, from the map in `tools/quality/areas.json` ([0511](../decisions/0511-journeys-of-the-area.md)) |
| `npm run check:done -- description.md` | A pull request description and its files against the [rule of done](../done.md) |
| `npm run test:catalog` | The journeys tagged `@catalog` on the published catalog; every other browser test uses a fixed one ([0512](../decisions/0512-fixed-test-catalog.md)) |
| `node tools/quality/contract.mjs <reports>` | In Full: every promise of the [contract](../product/contract.md) passed in Chrome and Safari ([0514](../decisions/0514-the-contract.md)). `npm test` checks that each has its tests |
| `npm run test:light` | Core journeys including a backup file round trip and a new release in both browsers |
| `npm run test:full` | Start and follow one complete CI run on clean main. Include every journey, rehearsal, quality, security, licence and action cost check |
| `npm run verify:staging` | The security of the release staging serves: public headers, then both accounts from the Mac. Production requires it for the live generation ([0513](../decisions/0513-verify-the-code-verify-staging.md)) |
| `npm run test:regressions` | Only the tests that keep fixed bugs fixed ([register](../quality/regressions.md)) |
| `npm run render:screens` | Every screen with a month of study history, Day and Night, beside its mockup in `docs/design/rendered/compare/` |
| `npm run render:link-preview` | The four share images, one for each language ([0211](../decisions/0211-share-fluent.md)) |
| `npm run render:pix-qr` | The Pix QR code in Support Fluent, from the key in `lib/support.ts` ([0080](../decisions/0080-pix-in-support-fluent.md)) |
| `npm run test:perf` | Frame pacing and layout counts with the CPU slowed four times |
| `npm run test:perf:sync` | Saving a long history (1,600 cards, 20,000 ratings from before sync) to the account while the learner studies, and a new phone restoring it: frames, long tasks, requests and bytes with the CPU slowed four times ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)) |
| `npm run test:network` | Requests, bytes and waits of a first install, a launch and Download library behind a stand-in for Cloudflare's edge (HTTP/2, compression, a delay per answer); Full runs it without the library and fails when a later launch downloads something ([0583](../decisions/0583-a-later-launch-downloads-nothing.md)) |
| `npm run load-test -- 10k` | [Local k6 test](../operations/load-test.md) of concurrent learner days on a temporary Worker. The same command accepts `100k` and `1m`. |
| `npm run test:crowd -- 50` | [Crowd test](../operations/load-test.md#check-many-learners-at-once): many learners on one to three phones each, with restarts, scheduled jobs and a sign-up burst, on a temporary Worker; every phone and store must end exactly as its learner left it. The same command accepts `200`, `1k` and `3k` ([0263](../decisions/0263-crowd-test.md)) |
| `npm run test:lighthouse` | Lighthouse scores and lab Web Vitals on a phone within budget, and both apps installable ([0025](../decisions/0025-quality-and-security-checks.md)) |
| `npm run check:size` | Scripts, styles, fonts, service worker, the Worker ([0536](../decisions/0536-the-worker-leaves-certificates-out.md)), the offline release and all four link preview images together within their size budgets |
| `npm run check:pwa` | pwa-check, pinned, on the install manifest, its icons and screenshots, the launch images and the service worker; fails on any warning not listed with its reason ([0091](../decisions/0091-install-screenshots-and-pwa-check.md)) |
| `npm run check:headers` | Content Security Policy and the other security headers on documents, assets, the service worker and the API |
| `npm run check:site` | What every deploy checks on staging and production from outside: headers, sign-in, the service worker, the public manifest digest and the signed-out refusal for recordings, the admin; the save route turning a signed-out phone away; on staging and in CI also a learner who signs in with nothing saved, studies, saves the answer to the account and studies offline ([0063](../decisions/0063-staging-before-production.md), [0143](../decisions/0143-the-deploy-check-starts-its-test-learner-afresh-and-proves-the-save.md)) |
| `npm run check:code-scan` | No Semgrep security finding; in CI also gitleaks, `npm audit`, `npm audit signatures` and zizmor |

| Browser test file | Covers |
| --- | --- |
| `first-open.spec.ts` | Welcome, first sign-in straight to the first card, and the line on Translation assistance after round one |
| `navigation.spec.ts` | Tab and screen navigation, history and return behaviour |
| `phone-matrix.spec.ts` | The five tabs offline across languages, appearances and phone widths |
| `sign-in.spec.ts` | Open sign-up, codes (wrong, expired, used, resent), the human check, new account pacing, two addresses per browser, sign-up modes, blocking, signing out |
| `passkeys.spec.ts` | The question after the first sign-in and its answers, by its name on an iPhone, nothing about it on a phone without one, a phone that already holds the key, making a passkey, signing in with it twice, removing it here and elsewhere, confirming by code and by Google, closing the dialog, no connection, another account, a phone that keeps none, the first card offline. Chrome uses its own virtual authenticator, Safari a stand-in |
| `google-sign-in.spec.ts` | Sign in with Google for a new and an existing account, a busy provider, cancelling, finishing in another browser view, paused sign-up, blocked accounts, the admin, the privacy policy |
| `study.spec.ts` | Both faces, turning the card, rating by button, swipe and key, swipes from text, a tap and reversed or completed drags from Translate, hints, Undo, hiding, failed saves, missed cards returning, end-of-session states |
| `gestures.spec.ts` | Swipe assignments and reset, what each swipe did, edge swipe back on iPhone, haptics on iPhone and Android |
| `library.spec.ts` | Order, filters, search, an expression's page, hiding and restoring, personal expressions, sharing with the editor |
| `progress.spec.ts` | Estimate and its change, scheduled recall, reviews and new cards for Today, 7 and 30 days |
| `random-days.spec.ts` | Days drawn at random, played in the real app: the phone keeps exactly what the learner did, and a new phone gets the same (0490) |
| `settings.spec.ts` | Appearance, interface language, explanations and Translate, pronunciation, study choices, the Settings list |
| `audio.spec.ts` | Installed voices, speed, playback through translation, Undo and navigation, range requests, offline downloads and recovery |
| `learners.spec.ts` | Someone who has never seen Fluent, from the welcome to the end of a first round; then every main screen, online and offline, for learners in each state ([0490](../decisions/0490-learners-in-every-state.md)) |
| `listen.spec.ts` | Listen locked until five expressions were missed, the hands-free playlist hardest first, moving between expressions, passes that start again, silent until Play, Play when opened, Start from the beginning, new misses joining, the wait, languages without recordings, refused recordings, offline |
| `data.spec.ts` | Offline study, library and progress; the offline sign-in message; backup across phones and its refusals |
| `account-progress.spec.ts` | Progress saved in the account: a D1 copy and checkpoint without the old phone, a new phone gets the answers, hidden cards, expressions and notes; Undo across phones; Save automatically off sends nothing; offline; a session that ended; a slow account |
| `usage.spec.ts` | Usage statistics kept offline and uploaded, the admin report, learner pages and export, switching statistics off; faults reaching Health without their message, a launch that could not open the learner's data, a real crash, a full phone, a missing page, the fault-details switch and the cleanup warning |
| `home-screen.spec.ts` | The Add to Home Screen note and its steps for each iPhone browser, Android installation from the welcome, Settings and All done, weekly reminders by Web Push, the note on computers |
| `updates.spec.ts` | Partial updates, next-launch adoption, owner rollback, automatic rollback after two failed starts |
| `admin-passkeys.spec.ts` | A passkey for Admin: made after Google, signing in with it twice, removing it, losing the role, closing the dialog, no connection, a browser that keeps none, and neither app taking the other's key |
| `admin-phone.spec.ts` | Large type, resizing, invitation sheets, search, account actions, releases, Health and the 90-day chart |
| `admin.spec.ts` | Console sign-in, owner alert switch and notification worker, sign-up controls, High load mode and daily cap, people (block, invite, roles), catalog, releases |
| `support.spec.ts` | Ko-fi webhook checks and privacy, the Support card, the Support line and its note in Settings |
| `invitations.spec.ts` | Join by link or code, show and share saved codes offline, manage grants and seats in Admin |
| `share.spec.ts` | Settings › About: Share Fluent and its copy fallback, a private issue report in Fluent and retry after losing its receipt; the one-time invitation after a strong day |
| `accessibility.spec.ts` | axe-core WCAG 2.2 A and AA on every screen, sheet and guide, Day, Night and 320 pt, and the admin console |
| `layout.spec.ts` | No sideways overflow on any screen at 320 pt, late translation above Restore, text growth and reflow at 200% and 300% |
| `link-preview.spec.ts` | Preview languages, cache validation, absolute addresses, localized images, `robots.txt`, and phones never downloading the image |

Not covered in a browser: waiting for Wi-Fi before a full download (the service worker reads the connection
type, which a test cannot set), and how anything feels on a real phone. Real iPhone and Android passes are
still to be done (decision 0010).

## Feature flows

One flow per decision, as the code runs today. The [system diagrams](system-diagrams.md) show the whole system.

### Sign-in and email

#### Trying the first expression (0079, 0092, 0323)

```mermaid
flowchart LR
  Welcome[Welcome] -->|Bundled sample| Audio[One play control for circle and wave]
  Study[Study or pronunciation settings] -->|Expression| Audio
  Audio -->|Tap| Player[Existing audio player]
  Audio -->|Drag on Study| Swipe[Card takes the pointer]
  Welcome -->|Tap elsewhere on card| Turn[Turn the sample to meaning and example]
```

#### Sign-in (0221, 0331, 0332, 0537)

```mermaid
flowchart LR
  SignIn[Sign in] --> Google[Continue with Google] --> Account
  SignIn --> Passkey[Passkey, on a phone where one was turned on] --> Account
  SignIn --> CodeChoice[Email or invitation code] --> Email[Email address] --> Mail[Paced delivery or relay]
  Mail -->|Email| Resend[Resend]
  Resend --> Code[Code field in Fluent]
  Mail -->|Relay| Code
  Code -->|Verify| Account[Same account]
  Account -->|First sign-in on the phone, nothing asked| Study[First card]
  Study -->|Once per phone, after Google or a code| Ask[Use Face ID or a passkey next time?]
```

#### Verification email (0147)

```mermaid
flowchart LR
  Request[Email sign-in] --> Template[One language and one verification code]
  Template --> Plain[Plain text]
  Template --> Html[HTML without links or images]
  Html --> Resend
  Plain --> Resend
  Request -->|OTP-Token for the requesting origin| Resend
  Resend -->|Multipart alternative| Inbox
```

### Reading and type

#### Reading a study card (0059, 0163, 0321, 0324)

```mermaid
flowchart LR
  Study[Space below Undo] --> Front[Expression and sound]
  Front <-->|Turn| Back[Meaning then example]
  Back <-->|Translate| Words[Translated lines in the same place]
  Study --> Room{Enough room?}
  Room -->|Yes| Fixed[Keep ratings in place]
  Room -->|No| Scroll[Scroll the whole card]
```

#### Leaving a screen (0084, 0316)

```mermaid
flowchart LR
  Exit[Old screen becomes inert] --> Slide[Slide out]
  Slide --> Done[Finish] --> Clear[Svelte removes the old screen]
  Slide -->|Browser cancels| Check{Still leaving?}
  Check -->|Yes| Done
  Check -->|No| Return[Leave the current screen alone]
```

#### Reading position and keyboard focus (0227, 0228, 0256, 0257, 0319)

```mermaid
flowchart LR
  Font[Font or type change] -->|Open dialog| All[All measured paragraphs and headings]
  Open[Panel opens with a width] --> All
  Font -->|Elsewhere| Tight[Previously fitted paragraphs]
  All --> Hold[Keep height during trial sizes]
  Tight --> Hold
  Hold --> Fit[Apply final size] --> End[Keep the end of the panel in reach]
  Settings[Settings opens] --> Title[Update page title]
  Title -->|Already inside| Row[Keep chosen control]
  Title -->|Outside| Back[Heading or saved row]
  Downloads[Tab on Offline downloads] -->|Files pending| Controls[Download controls]
  Downloads -->|Complete| Region[Named scroll area with confirmation]
  Controls -->|Paused| Resume[Show how to resume or why it is waiting]
```

#### Text fitting (0224, 0255, 0259)

```mermaid
flowchart LR
  Text[Catalog or interface text] --> Display[Shared display copy with whole compounds]
  Display --> Wrap[Wrap between words]
  Account[Account and data explains which cards the phone keeps in four languages] --> Display
  Wrap --> Measure[Reserve one pixel while measuring words]
  Measure -->|One word still too wide| Fit[Adjust spacing then size]
  Fit --> Both[Learner and Admin]
  Segments[Measure regular and selected labels] --> Uniform[One size for all choices]
  Uniform -->|One row| Slide[Slide highlight between options] --> Both
  Uniform -->|Stacked| Fill[Selected button shows its own background] --> Both
```

#### Learner typography (0271, 0312, 0313, 0315, 0317, 0318, 0321, 0322, 0329, 0330, 0545)

```mermaid
flowchart LR
  Tokens --> Bar[Fixed tab bar with flexible columns] --> Names[One size for all visible names]
  Tokens[Shared sizes, tracking and spacing] --> Base[Learner type roles in base.css]
  Base --> Titles[Balanced titles on the same edge]
  Titles --> Column
  Base --> Section[Section heading and paragraph]
  Base --> Question[ConfirmSheet uses the same heading and note]
  Base --> Row[ToggleRow with label and switch]
  Row --> Note[Full width note linked to the switch]
  Section --> Column[One column set by the container]
  Question --> Column
  Question --> Answers[Shared full-width button labels] --> Fit
  Titles --> Close[Reserve a margin for Close] --> Fit
  Note --> Column
  Base --> Labels[Field labels fit independently of input] --> Fit
  Column --> Fit[Shared text fitting]
  Fit --> Notice[Result and Undo above the next term]
  Fit -->|Side actions at their reading floor| Space[Use the spare margin and keep both arrows]
  Screen[System size sample, window and fonts] --> Fit
  Label[Changed headings, labels and row values] --> Fit
  Scroll[Reading area changes size or content] --> Edge[Shared overflow action] --> Fade[Fade the edge if text continues]
  Address[Account and Settings email] --> Parts[Keep each side of the address intact when possible] --> Fit
  List[Library and Progress row text] --> Batch[Group new lines and their protected hyphens once] --> Fit
```

The unit check reads learner components, including screens loaded on demand.
R280 to R283 measure the result in both browsers. R319 to R321 cover live size changes, including
when no fitted control is mounted (0312). The page is measured once at start, before the app mounts, and again
only when the page, the sample or the fonts change size (0545).

#### Example emphasis (0223, 0461)

```mermaid
flowchart LR
  Catalog[English example with final punctuation] --> Match[Match at build time]
  Match -->|No direct match| Alternate[Alternate catalog wording]
  Match -->|Match| Bounds[Save the start and end in the catalog]
  Alternate -->|Match| Bounds
  Alternate -->|No match| Stop[Stop the build]
  Bounds --> Answer[Split the sentence on the phone]
  Answer --> Study
  Answer --> Listen
  Answer --> Library
  Answer --> Pronunciation
```

### Library, downloads and Listen

#### Switching recordings (0071, 0326)

```mermaid
flowchart LR
  Next[Next expression] --> Switch[Use the next recording on the same player]
  Switch --> Read[Keep the previous recording readable]
  Read -->|Metadata, refusal or leaving Listen| Release[Release the previous address]
```

#### From opening Listen to the first sound (0161, 0187, 0533)

```mermaid
flowchart LR
  Open[Open Listen] --> Ready{List ready?}
  Ready -->|No| State[Progress, preparation or help]
  Ready -->|Yes| Silent[Player, silent: saved expression, or how it works]
  Silent -->|Previous, Next, list| Silent
  Silent -->|Play or Start from the beginning| Start[Unlock the sound in the tap, load the recording]
  Tab[Tap on Listen's tab with Play when opened on] --> Start
  Start -->|Leaving, or a failure| Silent
  Start -->|The recording sounds| Keep[Save the place, count the start, download ahead]
```

#### Library routes (0189, 0328, 0334)

```mermaid
flowchart LR
  Results{Any results?} -->|Yes| Open[Open the expression]
  Open -->|No meaning yet| Edit[Add a meaning]
  Results -->|No| Empty{What is empty?}
  Empty -->|Search| Clear[Clear the query]
  Empty -->|Mine| Add[Add an expression]
  Add --> Save{How to save?}
  Save -->|Keep private| Personal[Personal expression]
  Save -->|Share after consent| Queue[Local queue without private note]
  Queue --> Personal
  Empty -->|All| Hidden[Show hidden cards] --> Open
  Empty -->|Hidden| Explain[Explain what appears here]
```

#### Library layout (0103, 0291, 0314)

```mermaid
flowchart LR
  Controls[Search and filter height] --> Area{Over half the surface?}
  Area -->|Yes| All[Scroll controls with rows]
  Area -->|No| List[Scroll rows only]
  All --> Window[Rows near the viewport]
  List --> Window
  Cache[Measured heights and estimates] --> Window
  Cache --> Space[List height and space above the first drawn row]
  Window --> Flow[Browser stacks the drawn rows at their actual heights]
  Space --> Flow
  Flow --> Observer[ResizeObserver updates the cache and scroll position]
  Observer -->|Next frame| Cache
```

#### End of a round (0111, 0148, 0333)

```mermaid
flowchart LR
  Local[Study on the phone] --> Done{Any cards left in this round?}
  Done -->|Yes| Card[Study card]
  Done -->|No| End[Completed count if any and next review if known]
  End --> More{New cards left?}
  More -->|Yes| Round[Learn 10 more]
  More -->|No| Empty[No new cards left]
  Empty -->|Hidden cards exist| Restore[Open Hidden in Library]
```

#### Smart download (0226)

```mermaid
flowchart LR
  Study[First card] --> Near[Current, next and near round]
  Study -->|After setup and idle| Plan[Plan and forecast up to 200]
  Plan --> Local[Local order for offline rounds]
  Plan --> Limit[Space and connection checks]
  Limit -->|One card at a time| Queue[Background queue after updates]
  Near --> Cache[Verified cache]
  Queue --> Cache
```

#### Pronunciation (0059, 0169, 0337, 0457)

```mermaid
flowchart LR
  Sample[English preview] --> Play[Play this passage]
  Meaning[Study meaning] --> Shown{English?}
  Shown -->|Yes| Play
  Shown -->|No| Quiet[Keep preference for later]
  Play --> Clip{Indexed recording?}
  Clip -->|Yes| Recording[Play recording]
  Clip -->|No| Voice{Local US English voice?}
  Voice -->|Yes| Speak[Read this line on the phone]
  Voice -->|No| Install[On tap, suggest installing a voice]
  Recording -->|Missing offline| Connect[On tap, suggest reconnecting]
```

#### Audio checks between Listen passes (0258)

```mermaid
flowchart LR
  Read[WebKit reads WAV length] --> Range[Failed byte range]
  Range -->|Starts at the length| Playing{Same address playing?}
  Range -->|Other byte| Error[Keep console error]
  Playing -->|No| Error
  Playing -->|Yes| Probe[Account for one end probe]
```

### Progress

#### What the figures describe (0065, 0189, 0327)

```mermaid
flowchart LR
  Cards[Studied cards that are visible] --> Estimate[Estimated recall today]
  Estimate --> Change[Change since an earlier estimate]
  Snapshot[Saved estimate on this phone] --> Change
  Period[Today, week or month] --> Activity[Activity chart and totals]
  Log[Ratings on this phone] --> Activity
  Log -->|First answer| Difficulty[Difficulty of new cards]
```

#### Account status after a change (0162, 0320, 0335)

```mermaid
flowchart LR
  Save[Copies of progress] --> Pending[Changes on this phone]
  Save --> File[Separate backup file with private notes]
  Pending --> Mode{Save automatically?}
  Mode -->|Yes| Auto[Wait for the next account update]
  Mode -->|No| Link{Online?}
  Link -->|No| Later[Explain when Save now will work]
  Link -->|Yes| Tap[Ask the learner to tap Save now]
  Later -->|Back online| Tap
```

#### Checkpoint reader (0233)

```mermaid
flowchart LR
  Save[Finished save] -->|No work pending| Build[Choose confirmed changes to retain]
  Build -->|Positions and cursors only| Sync[Progress sync]
  Sync -->|Checkpoint pages| Merge[Existing account merge]
  Merge -->|Final page committed| Cursor[Resume newer batches]
  Merge -->|Interrupted| Retry[Read again]
```

Ordinary batches use format 1. A phone that reads checkpoint pages sends format 2 or more, and the store offers a
checkpoint to fold only to one that sends 5, whose checkpoints keep every answer.
See [0233](../decisions/0233-phone-checkpoints.md) and [0590](../decisions/0590-a-checkpoint-keeps-every-answer.md).

### Address and promotion

#### Check for updates in About Fluent (0106, 0341)

```mermaid
flowchart LR
  Button[Check for updates] --> Online{Online?}
  Online -->|No| Offline[Show offline until reconnection]
  Online -->|Yes| Check[Ask the service worker]
  Check -->|No answer| Retry[Offer another check]
  Check -->|Reply| Result[Follow release status on this screen]
  Result -->|Session ended| SignIn[Offer sign-in here]
```

#### Promotion setup (0222)

```mermaid
flowchart LR
  Owner -->|Hidden paste| Setup[Guided setup]
  Setup -->|Cloudflare token and site files| Environment[GitHub production environment]
  Setup -->|Read workflow| GitHub
  Setup -->|GitHub Actions token for Fluent| Staging[Staging Worker]
```

### Admin

#### Admin workspace (0229, 0231, 0232)

```mermaid
flowchart LR
  Session[Online Admin session] --> Sections[Section in browser history]
  Sections --> Desk[Independent desktop sidebar]
  Sections --> Phone[Phone tabs keep selection in view]
  Desk --> Page[English page heading and actions]
  Phone --> Page
  Page --> Panels[Counts, filters, lists and empty states]
  Panels --> Records[Accounts, pending codes, issues and releases]
  Records --> Wide[Columns on a wide panel]
  Records --> Narrow[Details and actions below the name on a phone]
  Panels --> Data[Scrollable comparison tables]
  Panels --> Daily[Daily chart and keyboard selection]
  Daily --> Readout[Selected day under the plot]
  Page --> Invitations[Invitations with a separate message language]
  Invitations --> Sheet[Scrolling sheet with Close in reach]
  Type[System text size] --> Page
  Type --> Phone
```

#### Usage bars (0230)

```mermaid
flowchart LR
  Installs[Latest record per install] --> Counts[Counts by release ID]
  Counts --> Labels[Group by displayed generation]
  Labels --> Share[One share per label] --> Bars[Usage bars]
  Records[Original daily summaries] --> Export[JSON export]
```
