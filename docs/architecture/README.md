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
| `worker/migrations` | D1 schema for accounts, sessions, codes, submissions, publications, audit | Cloudflare D1 |
| `packages/shared` | Contracts shared by all three: release manifest, content shards, API types, design tokens | Build time |
| `tools/catalog` | Catalog CSV to content-addressed text shards | Developer machine |
| `tools/release` | Release assembly, publishing, deployment, local development | Developer machine |
| `tools/audio` | ElevenLabs seed generation and app audio mastering | Developer machine |

## Storage

| Store | Holds | Never holds |
| --- | --- | --- |
| R2 `fluent-objects` | Learner HTML snapshots, release manifests, code, text shards, audio clips. Keys contain SHA-256 digests; bytes under a key never change. | Personal data |
| D1 `fluent-core` | Users and roles, code challenges (HMAC), sessions (HMAC), shared submissions, publication generations, audit log | Learning history, private notes |
| Phone: Cache Storage | Verified immutable objects (`fluent-assets-v1`) and committed HTML snapshots (`fluent-html-v1`) | API responses |
| Phone: IndexedDB `fluent-release` | Active, previous and candidate snapshot pointers, verification records, client pins | Study data |
| Phone: IndexedDB `fluent-user-<account>` | Card memory states, review events, daily plan, snapshots, personal expressions, outbox, settings | Anything from other accounts |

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

1. **Launch.** The service worker answers the navigation with the committed HTML snapshot. No network wait.
2. **Boot.** The page loads its own release manifest (from its HTML), the English catalog and the audio
   index from Cache Storage, opens the account database and shows the first card.
3. **After the first card.** The page acknowledges a healthy boot, asks for an update check, flushes the
   submission outbox and requests persistent storage.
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
- Keyboard: Space reveals; 1 Really hard, 2 Recalled, 3 Effortless; H hides; Z undoes.
