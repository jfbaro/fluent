# Architecture

How the code implements the specifications. Normative behaviour is in the
[Cache, offline-first and release specification](cache-offline-release-spec.md) as amended by the
[decisions](../decisions/README.md).

## Components

| Folder | What it is | Runs on |
| --- | --- | --- |
| `apps/learner` | Learner PWA, phone only. Svelte 5, TypeScript, Vite. FSRS-6 via `ts-fsrs`. IndexedDB for all study data. | The learner's phone |
| `apps/learner/src/sw` | Learner service worker, served at the stable URL `/sw.js` | The learner's phone |
| `apps/admin` | Admin PWA at `/admin`, responsive and mobile first, online only | Any browser |
| `worker` | The only server code: routing, sign-in, admin API, publication, immutable objects | Cloudflare Workers |
| `worker/migrations` | D1 schema: accounts, sessions, codes, submissions, publications, audit, usage statistics | Cloudflare D1 |
| `packages/shared` | Contracts shared by all three: release manifest, content shards, API types, usage statistics format, security headers, design tokens | Build time |
| `tools/catalog` | Catalog CSV to content-addressed text shards | Developer machine |
| `tools/release` | Release assembly, publishing, deployment, local development | Developer machine |
| `tools/audio` | ElevenLabs seed generation and app audio mastering | Developer machine |
| `tools/design` | App icon PNGs from the SVG sources | Developer machine |
| `tests` | Browser checks (`e2e/`) and frame timing (`perf/`) against a local Worker | Developer machine |

## Storage

| Store | Holds | Never holds |
| --- | --- | --- |
| R2 `fluent-objects` | Learner HTML snapshots, release manifests, code, text shards, audio clips. Keys contain SHA-256 digests; bytes under a key never change. | Personal data |
| D1 `fluent-core` | Users and roles, code challenges (HMAC), sessions (HMAC), shared submissions, publication generations, audit log, daily usage statistics (`usage_days`), Ko-fi payments (`support_payments`) | Learning history, private notes, card-level data, supporter emails |
| Phone: Cache Storage | Verified immutable objects (`fluent-assets-v1`) and committed HTML snapshots (`fluent-html-v1`) | API responses |
| Phone: IndexedDB `fluent-release` | Active, previous and candidate snapshot pointers, verification records, client pins | Study data |
| Phone: IndexedDB `fluent-user-<account>` | Card memory states, review events, daily plan, snapshots, personal expressions, outbox, settings | Anything from other accounts |
| Phone: IndexedDB `fluent-usage` | Daily usage summaries per account with local and confirmed revisions, install ID, upload schedule | Card IDs, text, answers |

## Release flow

```text
npm run build
  content shards ─┐
  learner bundle ─┼─> assemble-release ─> build/release/objects/<key>   (every object named by its digest)
  icons, install  ─┘                     release.json                    (HTML key, manifest key, object list)
npm run deploy
  wrangler deploy (Worker code, /sw.js, /admin)
  publish: POST /publish/missing ─> PUT missing objects ─> POST /publish/commit (verifies, then generation + 1)
```

The Worker verifies that the HTML and manifest exist, that the HTML points at that manifest, that the
manifest digest matches its key and that every required object is stored with the declared digest. Only
then does it insert the next generation. A rollback republishes an older HTML object as a newer generation.

## On the phone

1. **Launch.** The service worker answers the navigation with the committed HTML snapshot and the same security
   headers and Content Security Policy the Worker sends (`packages/shared/src/security.ts`). No network wait.
2. **Boot.** The page loads its own release manifest (from its HTML), the English catalog and the audio
   index from Cache Storage, opens the account database and shows the first card.
3. **After the first card.** The page acknowledges a healthy boot, asks for an update check, flushes the
   submission outbox, requests persistent storage, records launch time, builds the Library order in idle time
   and, if due, uploads usage statistics.
4. **Update.** A new publication is staged under its own snapshot key; only missing objects are downloaded
   and verified. The next launch commits it in one IndexedDB transaction. Two unacknowledged boots roll back
   to the previous healthy snapshot.
5. **Audio.** After every card change the page asks for the current and next two cards' clips at priorities
   0, 1 and 2. Full library downloads use priority 4 and pause on cellular unless allowed.
6. **Cleanup.** After a healthy boot, objects not reachable from the active, previous, candidate or
   live-pinned releases are deleted.

## Spec coverage

| Cache spec | Where |
| --- | --- |
| 3 Resource model and headers | `worker/src/index.ts`, `objects.ts`, `publication.ts` |
| 3.2 Content addressing | `tools/catalog/build-content.mjs`, `tools/release/assemble-release.mjs`, Vite file names |
| 4 Manifests | `packages/shared/src/release.ts` |
| 5 Local storage | `apps/learner/src/lib/db.ts`, `sw/service-worker.ts` |
| 6 Startup and routing | `sw/service-worker.ts` (`navigate`, `immutable`) |
| 6.2 Range requests | `sw/service-worker.ts` (`sliceRange`), `worker/src/objects.ts` |
| 7 Atomic promotion, health, rollback | `sw/service-worker.ts` (`discover`, `stage`, `promote`, `rollback`, `acknowledge`) |
| 8 Publish and rollback | `tools/release/publish.mjs`, `worker/src/publication.ts` |
| 9 Smart and full downloads | `sw/service-worker.ts` (coordinator, `startBulk`), `apps/learner/src/lib/app.svelte.ts` (`prefetch`) |
| 10 Storage and GC | `sw/service-worker.ts` (`collectGarbage`) |
| 11 Recovery, privacy | stable `/sw.js`, `apps/learner/src/lib/backup.ts`, decision 0002 |

## Learner study engine

- `lib/scheduler.ts`: FSRS-6 with 90% retention, 365-day maximum, learning steps 1 and 10 minutes,
  relearning 10 minutes. Daily plan: due work first, then new cards up to the daily limit, capped at 100.
- `lib/study.svelte.ts`: one rating writes the card state and the review event in a single transaction.
  Undo restores the previous state, face and counts. Hiding never creates a review event.
- `lib/swipe.ts`: pointer gesture with axis lock, velocity and distance thresholds, return to rest on an
  ambiguous or reversed drag, commit on release. Frames only write `transform` and two CSS variables.
- `lib/gestures.ts`: the swipe layout (one action per direction, swap on conflict). `components/GestureGuide.svelte`
  is the first-use overlay; `screens/SwipeGuide.svelte` edits the layout (decision 0012).
- `lib/edge-back.ts`: edge swipe back in the installed iPhone app. `App.svelte` renders the previous screen under
  the dragged one and finishes the normal pop transition from the release point.
- `lib/haptics.ts`: one tick at the commit distance (Vibration API, or the iOS switch haptic).
- Keyboard: Space reveals; 1 Really hard, 2 Recalled, 3 Effortless; H hides; Z undoes. Keys follow actions,
  not the swipe layout.

## Usage statistics (decision 0011)

```text
screens, study, audio, swipe ──count()──> usage.ts (in memory)
                                             │ every 2 s, or localStorage when the page hides
                                             ▼
                               usage-store.ts: IndexedDB fluent-usage, one record per account and day
                                             │ at most once per 24 h after a success; page or service worker
                                             ▼
               POST /api/v1/usage ──sanitizeDay──> D1 usage_days (highest revision per user, install, day)
                                             │
                                             ▼
                      GET /api/v1/admin/usage ──> Admin › Usage (totals, daily chart, speed, learners, errors)
```

`lib/frames.ts` measures frame pacing during swipes, screen changes and library scroll with a
requestAnimationFrame loop; the refresh rate is estimated per motion (60, 90 or 120 Hz).

## Checks

| Command | What it proves |
| --- | --- |
| `npm run check` | Type and Svelte checks with zero errors and zero warnings |
| `npm run check:unused` | No unused files, exports or dependencies (knip) |
| `npm test` | Unit tests: scheduler, progress, highlight, typography, release manifest, catalog build, usage format and store, swipe layout, frame pacing |
| `npm run test:journey` | Sign-in to offline relaunch in Day and Night, CSP on the installed app |
| `npm run render:screens` | Every screen with a month of study history, Day and Night, beside its mockup in `docs/design/rendered/compare/` |
| `npm run test:gestures` | Gesture guide, swipe layout, offline statistics and upload, admin report and Usage tab |
| `npm run test:edge-back` | Edge swipe back and the iPhone haptic switch |
| `npm run test:support` | Ko-fi webhook: token check, idempotent retries, privacy of messages and emails, admin Support card |
| `npm run test:a11y` | axe-core WCAG 2.2 A and AA on every screen, Day, Night and 320 pt |
| `npm run test:updates` | Partial update, pinning, next-launch adoption, rollback |
| `npm run test:perf` | Frame pacing and layout counts with the CPU slowed four times |

Browser checks need `npm run dev` running. Real iPhone and Android passes are still to be done (decision 0010).
