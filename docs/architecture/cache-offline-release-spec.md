# Cache, offline study and release management

Checked on 19 December 2026 against the [service worker](../../apps/learner/src/sw/service-worker.ts),
[learner page](../../worker/src/release/learner-page.ts), [publication handler](../../worker/src/release/publication.ts) and [release builder](../../tools/release/assemble-release.mjs).
This is the implemented contract. The [original design](https://github.com/jfbaro/fluent/blob/d2934b290b1637b856188b3dbe46cb8a7bc53a64/docs/architecture/cache-offline-release-spec.md)
records earlier alternatives. The [decisions](../decisions/README.md) take precedence.

## 1. Scope

A prepared learner can open, study, rate, undo, search and save locally offline.
A release can arrive while the learner is studying. It must never replace the
running page underneath them or clear their work. The last usable version stays
available until the next one is ready. Admin is online only.

## 2. What the phone can promise

| Situation | Behaviour |
| --- | --- |
| First visit or cleared origin | Needs a connection. A signed-in page requests setup. Wait for offline readiness before relying on the copy. |
| Prepared phone, no connection or expired session | Open local data. Keep pending writes. Read installed text in all four languages. Play available recordings. |
| New phone after sign-in | Skip an empty account. With automatic saving enabled, an empty local library and a possible saved copy, show a slow restore notice at four seconds and wait at most 15 seconds for that restore. Continue unfinished work later. |
| Online-only action | Authentication, creating or cancelling an invitation, new account transfers and Admin need the network. A member can still display a saved invitation or its QR code offline. |
| Storage denied or evicted | Request persistence after launch. Keep working files on a failed update. Full origin loss can only be recovered from another copy, account save or backup file. |

Offline readiness covers the required release. It does not promise that every
optional clip is on the phone. A file backup and the private account copy protect
different failure cases. Neither can recover an unsent change lost with the only phone.

## 3. Resource model and headers

One Worker serves each site, at one address. The learner and Admin share that origin.
The free `workers.dev` address is off once the site's own domain answers. See
[0500](../decisions/0500-each-site-has-one-address.md).

### 3.1 HTTP and edge policy

| Request | Origin and access | Response and reuse |
| --- | --- | --- |
| `/` and learner routes | Current D1 publication and R2 HTML template, public | Private, no-cache, max-age 0, must revalidate. The edge keeps one copy per variant until a publication purges it ([0306](../decisions/0306-learner-page-at-the-edge.md)). An ETag match returns 304. |
| `/sw.js` | Static Assets, public, scope `/` | Private, no-cache, max-age 0, must revalidate. An unchanged worker answers 304. Never kept at the edge. Keep this URL unredirected. |
| `/assets/`, `/content/`, `/releases/` | Immutable objects from private R2, public through the Worker | One year, public, immutable for successful whole responses. No query string. |
| `/audio/` | Authorised recording from a separate Cache API store or R2 | One year, private, immutable on success. Single byte ranges supported. |
| `/admin/`, `/admin/alerts.js`, `/robots.txt` | Static Assets | Revalidate privately with the asset's ETag. The scoped alert worker only handles notifications. |
| `/admin/assets/` | Static Assets | Eligible for the same public immutable policy as learner assets. |
| `/api/v1/` | See [Worker routes](worker-routes.md) | Private responses. JSON uses no-store. Never enter the learner caches. |

[edgePolicy](../../worker/src/http.ts) permits shared Workers Cache reuse only
for the four public prefixes above, status 200 or 304, the exact public immutable
policy and no Set-Cookie. It removes CDN override headers. [Security headers](../../packages/shared/src/security.ts)
also apply to local HTML. A public release lets an older phone update even if
its account session has ended ([0113](../decisions/0113-releases-need-no-session.md)).

The HTML pointer is the highest publication generation. The router computes the
variant: language and the address the page names. It
asks the `LearnerPage` entrypoint for it with those values in the query, because
Workers Cache keys by path, query and Worker version, never by host or header.
A hit skips D1 and R2. A miss reads the pointer (each Worker instance keeps it
for two seconds), renders the variant and tags it `learner-page` for at most a
day. Each commit and republish purges the tag, then purges it again after five
seconds for a miss that read the old pointer during the commit. A runtime without
purge stores nothing. The ETag names the generation, language, template digest,
address and notice. HTML varies by Accept-Encoding and Accept-Language for the browser.

### 3.2 Content addressing

Keep every published key immutable. A changed object gets a new URL. Vite names
its own bundles. Other filenames use a digest or digest prefix. The inventory
stores full lowercase SHA-256 digests of decoded bytes. Audio uses
`/audio/<sha256>.mp3`. Reuse is by URL and digest, independent of the account
or the number of releases that reference a file.

## 4. Manifests and identity

The install manifest identifies the app with `id`, `start_url` and `scope` all
equal to `/`. It requests standalone portrait mode. Install screenshots, iPhone
launch images and the four preview images are published separately from the
phone's required inventory.

| Value | Meaning |
| --- | --- |
| `releaseId` | First 16 hex characters of the digest of the sorted asset URL and hash pairs |
| `releases/manifest.<digest>.json` | Release inventory. The filename uses the first 32 hex characters. The builder omits `builtAt` to keep identical inputs stable. |
| `html/learner.<digest>.html` | Immutable server template with a generation placeholder. The filename uses the first 32 hex characters. |
| `fluent-publication` | Monotonically increasing site generation injected into HTML and returned in `X-Fluent-Publication` |
| `fluent-release-manifest` and `fluent-release-manifest-sha256` | Same-origin inventory path and its full digest in HTML |
| `snapshotId` | SHA-256 of the served HTML text, including its substitutions. The same release can have several snapshots. |

[The shared contract](../../packages/shared/src/release.ts) uses schema 1,
worker protocol 1 and API contract 1. Each asset has `url`, `sha256`, `bytes`,
`kind`, `type` and `required`. Validation bounds the asset list at 500, a file at
25,000,000 bytes and required entries together at 60,000,000 bytes. The measured
[build budgets](../../tools/quality/budgets.json) are tighter.

`content` points to the catalog, three translated text shards, the required
Study audio index and any optional Listen indexes by voice and locale.
Recordings are referenced by the indexes. Required code includes lazy screens
and language bundles so they can open offline. Loading one language at launch
is separate from installing all four. Assembly checks the launch dependencies
in Vite’s manifest. A screen can import shared code without importing the
entry script, so unrelated edits leave its URL intact ([0455](../decisions/0455-smaller-launch.md)).

Each translated text shard in schema 2 carries its language and the digest of the ordered
catalog IDs. The page checks both and the card count before looking up a translation by
position. A failed check leaves the English text in place. Positions belong to one release.
Saved progress and audio still use stable IDs ([0461](../decisions/0461-compiled-catalog.md)).

## 5. Local storage

| Store | Responsibility |
| --- | --- |
| Cache Storage `fluent-html-v1` | One HTML response per `/__fluent/snapshot/<snapshotId>` |
| Cache Storage `fluent-assets-v1` | Complete verified objects shared across protected snapshots |
| IndexedDB `fluent-release` version 1 | `kv` for control, bulk state and reminder copy, `releases` for snapshots, `verified` for digest and size by URL, `pins` for client ownership |
| IndexedDB `fluent-shell` and `fluent-user-<accountId>` | Last account and its separate cards, reviews, personal expressions, outbox, snapshots and metadata |
| IndexedDB `fluent-usage` | Local daily counts, revisions, diagnostic state and pending worker faults |

The record format stays at 1. The release declares reads from 1 through 2 and
writes at 1. Only a library with the old `mine` store needs the version 2
upgrade to rename it to `personal` in one offline transaction. A new library
and an existing version 1 `personal` library stay at 1 ([0220](../decisions/0220-upgrade-personal-expressions.md)).
Never delete a blocked database or recreate it to complete an update.

## 6. Service worker and startup

The page starts registration without awaiting it, with `updateViaCache: 'none'`.
The worker calls `skipWaiting` on install and claims clients on activation.
A repaired script can take over without replacing the running learner release.
The page asks for a script update five seconds after registration is ready.

The prepared page opens the local account, settings, interface copy, manifest
and study data. No network response, account validation or release check gates
the first card. After rendering, the page acknowledges its boot. A readable
signed-out screen also counts. Signed-in background work includes setup, a
session check when due, private saving if enabled, outbox processing, persistence,
usage and deferred Library preparation.

### 6.1 Routing

Intercept same-origin learner navigations. Leave Admin, API, privacy, `/sw.js`
and file navigations alone. Skip subrequests with an Admin referrer. For
query-free GETs on the four immutable learner prefixes, use a complete cached
response first. For a known missing file, request and verify it with foreground
priority. A pass-through response after an unknown or unsuccessful lookup is
never added as a trusted object.

### 6.2 Recordings

Serve a single requested byte range from a complete cached clip, including an
open-ended or suffix range. Return 206 with length and Content-Range, or 416
for an unsatisfiable range. Never store a partial body as the complete object.

On the network check a pass bound to the session cookie, or validate the
session in the account store. Only then may an unconditional whole GET use
`fluent-audio-v1`. A miss or missing Cache API falls back to R2. Conditional
requests, HEAD and ranges bypass this cache. A whole GET uses one R2 read,
HEAD one metadata read and a valid range up to two reads. Local sign-out
clears both cookies. A remote block can leave an existing pass usable for at
most five minutes ([0239](../decisions/0239-clip-pass.md)).

## 7. Atomic promotion and rollback

```mermaid
stateDiagram-v2
  [*] --> Staging: Discover new HTML
  Staging --> Staging: Interrupted or waiting for compatible worker
  Staging --> Healthy: First setup verified
  Staging --> Ready: All required files verified
  Ready --> Unconfirmed: Next navigation
  Unconfirmed --> Healthy: Pinned client acknowledges
  Unconfirmed --> Quarantined: Two missed acknowledgements and previous copy
  Quarantined --> Previous: Serve last healthy snapshot
  Healthy --> Staging: Stage later publication alongside healthy copy
```

1. Discovery revalidates `/` with a 15-second deadline including its body.
   Coalesce concurrent checks and throttle ordinary checks to once a minute.
   Setup and manual checks can force a look. Ordinary discovery cannot start
   a first setup from an empty installation.
2. Require a non-redirected 200 HTML response with a positive safe generation,
   a `/releases/` manifest path and a full digest. Ignore lower generations.
   Retry an interrupted candidate, including old quarantines with no boot attempt.
   Keep a snapshot that failed to boot quarantined.
3. Save the HTML, then commit candidate metadata and the highest generation.
   Fetch and validate the manifest and Study index. An unreadable inventory,
   newer minimum worker protocol or higher minimum local read format prompts a
   worker update. Preserve the working release.
4. Require every mandatory download. A copy the browser already holds is
   used without a request, because each address names its bytes; a held copy
   that fails the digest is fetched once more past the browser cache. A new
   download must be a basic, non-redirected 200 response with the expected digest. Construct a fresh
   response with type derived from the URL and the actual byte length. Write
   the cache before marking the URL verified. Cached jobs check for both a
   matching record and a cached response. Also download the Listen index of
   each language whose index the phone holds for the active release, so Listen
   opens offline after the switch and cleanup sees its recordings (R290, R295).
5. With no active release, commit the verified first installation as healthy.
   Otherwise mark it ready. At navigation, commit the pointers and release
   records together in IndexedDB. Retain the last healthy snapshot as previous.
6. Count navigation attempts while unconfirmed. After two missed acknowledgements,
   the next navigation restores the previous snapshot if available. Keep the
   highest generation. Acknowledgement only applies to the pinned active snapshot.
   A missing local page falls back to the network, then to a translated 503 page.
   That navigation starts a discovery: when the network sends the active
   snapshot's exact bytes, the worker keeps them again. Offline readiness
   requires the active snapshot's page, never the objects alone (R508, A20).

Discovery also runs on reconnect and return to the foreground. After five
minutes away on Study, the page can reload to adopt a ready release. It waits
up to 1.5 seconds for status and cancels that reload on input, a screen change
or loss of visibility ([0055](../decisions/0055-updates-reach-an-app-left-open.md)).

## 8. Publication and server rollback

Follow the [operating guide](../operations/deploy.md#routine-release). One
successful first-attempt Full on the exact main commit is required before
either site changes. Staging must pass the outside check and
[Verify staging](../decisions/0513-verify-the-code-verify-staging.md). Production checks
the live upgrade base and copies the tested learner objects from staging.
The Worker, Admin and `/sw.js` are deployed separately from the R2 publication.

- Compare objects in batches of at most 100. Verify upload bytes against
  `X-Content-SHA256`. Reuse matching keys and refuse conflicting bytes.
- Before commit, read HTML and inventory, check the publication placeholder,
  manifest reference, manifest digest in its key, inventory structure and
  required objects' stored digests. An unchanged current HTML digest can
  reuse the current generation. A competing publication can fail the commit.
- Republish verifies an earlier release and appends a higher generation.
  Preserve historical objects and the publication sequence. Older phones
  can still need optional files and old readers.
- Repair a bad worker through the stable script path. Keep the account store,
  session reader and migrated libraries compatible even when republishing
  older UI. D1 alone cannot recover saves made after migration.

## 9. Smart and Full library downloads

### 9.1 Scope

The verified Study index lists optional expression, meaning and example clips.
Full library counts required assets plus those optional Study recordings.
Listen indexes and additional narration load on demand. They are outside that
total. The status reply reports bytes whose verification records match the
active inventory. It does not reread the entire cache to detect browser eviction.

### 9.2 Connection policy

Mobile data for bulk downloads starts off. Only a connection reported as
`cellular` blocks a request on that setting. An unknown transport does not
prove Wi-Fi and does not block a requested download. A blocked download waits
for Wi-Fi. The learner can allow mobile data. The longer Smart forecast also
checks data saving and requires a usable storage estimate.

### 9.3 Study lookahead

The [near queue](../../apps/learner/src/lib/study/study.svelte.ts) starts with the
current card and up to ten likely next cards. With at most three including
the current card, preview the next round while online. These requests replace
the original two-card limit ([0148](../decisions/0148-extra-rounds.md)).

After setup, eight seconds in foreground Study and an idle turn, Smart can
prepare up to 200 cards from the remaining plan and likely extras. Restart the
prediction on a new visit, connection or relevant setting change and at
two-round boundaries. Store a disposable upcoming order by topic on this phone.
Predictions never alter a rating, daily plan or goal. An offline extra round
can use that order ([0226](../decisions/0226-smart-study-day.md)).

### 9.4 Download coordinator

One in-memory queue per running worker coalesces URLs and raises priority when
a more urgent request joins. Study, releases and Smart share six slots,
with up to four for releases and Smart. Explicit library downloads have a
separate allowance. Only one group of 4 to 64 enters at a time (0303).
All background jobs use low browser priority. A recording fetched by
the service worker goes directly to digest verification and Cache Storage,
without a second copy in the HTTP cache.

| Priority | Work |
| --- | --- |
| 0 | Current card or a direct request for a known missing object |
| 1 | Next card |
| 2 | Rest of the near queue and preview |
| 3 | Release staging |
| 4 | Explicit Full library download |
| 5 | Longer Smart forecast, one card at a time |

A download that goes silent has failed (0592): after 15 seconds if someone waits
for it, after a minute if nobody does. For ordinary transient errors, retry up
to four attempts with exponential delay and jitter. A silent priority 0 file is
not retried: the person hears at once. Stop on lost connectivity, a refused
session, integrity failure or exhausted storage. A failed speculative job waits
for the next forecast. Pause removes queued bulk jobs. Running jobs may finish.

Only priority 4 audio sends `X-Fluent-Download: library`. A 503 with
`Retry-After: 3600` pauses this download for an hour and stores the deadline.
Study can still request that clip. Status checks can restart due, offline or
waiting downloads when conditions allow. Those wait while the browser says
offline; Download library asked for in Settings tries the site anyway, as the
browser can be wrong (0594). A running download comes back paused
after a worker restart. Resume reuses completed work. Closing the app cannot
guarantee background completion.

## 10. Space and cleanup

### 10.1 Capacity

[Smart download](../../apps/learner/src/sw/smart-download.ts) uses the lower
of quota and 500,000,000 bytes. Subtract the larger of estimated usage and
verified bytes, then reserve 20,000,000 bytes. Each new clip also counts at
least 4,096 bytes or 10% extra, whichever is larger. Stop before a card that
would exceed the remaining space. These limits apply to speculative work.
They do not reserve storage at the operating system level.

### 10.2 Reachability

Ten seconds after a newly promoted release is acknowledged, cleanup can run
if discovery and another collection are idle. Discovery that begins during a
cleanup waits for its end before it keeps anything: the files of a release that
arrived halfway would belong to none the cleanup knows (R581). Protect active, previous,
candidate and live-pinned snapshots. Keep their manifests, assets, Study
clips and references from locally held Listen indexes. If an inventory is
missing, stop. Skip in-flight files, remove unreferenced cache entries and
their verification records, and remove unprotected HTML responses. A page
closed over a day ago protects nothing, and its row in `pins` goes too.
This sweep never deletes the learner's databases or server objects.

## 11. Recovery, privacy and account data

- A rating is one local transaction. The private queue survives offline
  periods, failed uploads and ended sessions. The only progress endpoint is
  `POST /api/v1/progress/sync`. With automatic saving off, send nothing until
  Save now. Only the learner's phones retrieve their progress. Admin receives
  no answers or notes. Sharing an expression with the editor is separate.
- Normal saves start after three seconds, after a change within four minutes,
  every five minutes in active use and two seconds after returning. The page
  also tries to flush on hide. High load can request 15 minutes between
  automatic saves after a complete round. Save now and unfinished transfers
  continue ([0241](../decisions/0241-high-load.md)).
- [Account recovery](system-diagrams.md#progress-and-recovery) uses
  format 1 batches, format 2 checkpoint pages and the learner's SQLite store.
  The phone proposes retained positions for confirmed batches older than
  35 days. The store verifies them and removes only covered rows in the same
  transaction. Keep original phone history. A reader that needs an update
  must keep local work and finish restore with a compatible version.
- Merge answers once by identity. Undo is a separate event. Other conflicts
  use the latest change under [0115](../decisions/0115-one-rule-for-progress-conflicts.md).
  Only new cards per day, topics, retention and maximum interval travel as
  [account settings](../../packages/shared/src/synced-settings.ts).
- A [file restore](../../apps/learner/src/lib/progress/backup.ts) checks account,
  format and checksum before merging in one transaction. Preserve this phone's
  automatic saving, usage sharing and sharing confirmation choices. Keep the
  file private. It contains readable personal data.
- Never clear site data, unregister the learner worker as a rescue, redirect
  an address with installed phones, reset the publication sequence or erase a local account
  to force an upgrade. See [recovery](../decisions/0109-the-way-out-of-a-bad-release.md).

## 12. Performance and measurement

Use the [quality bar](../product/requirements.md#quality-bar) and the
[measurement protocol](../quality/performance-protocol.md). Separate the
installed launch from setup and restoration. Check foreground frame timing,
rating durability, network requests and storage separately. Browser emulation
cannot certify real phone timing, storage retention or suspension.

## 13. Interfaces and compatibility

[Page messages](../../apps/learner/src/lib/release/sw-protocol.ts) use protocol 1.
The worker recognises `status`, `setup`, `check-update`, `discover`, `booted`,
`want`, `smart`, `bulk` and `reminder-copy`. A `want` carries at most 12
processed entries with priorities 0 to 2. Only known URL and digest pairs
qualify. Older workers can ignore newer messages. Keep the HTML tags, release
schema, root identity, IndexedDB readers and stable script URL usable by old
pages. See the [implementation map](README.md#spec-coverage).

## 14. Acceptance and fault checks

Keep the scenario IDs from the original design. These describe evidence to
seek. The [coverage inventory](../operations/test-coverage.md) and actual run
results distinguish automation from outstanding device checks.

| ID | Scenario | Pass criteria |
|---|---|---|
| A01 | First online setup, then airplane mode | Entire textual catalog, local scheduling, settings and progress work after close/reopen |
| A02 | Cached startup with 30s network delay / DNS failure | Interactive card appears without awaiting network |
| A03 | Stop after new HTML arrives but before the changed script downloads | Previous healthy release starts offline |
| A04 | Kill process during cache write / before commit / after commit | Coherent old or new release. Recovery without losing progress |
| A05 | Missing, wrong digest or 404 dependency | Keep active release. Reconstruct content types from the URL. |
| A06 | Change one script and keep the same text and audio | Transfer only new HTML, manifest and genuinely missing assets |
| A07 | Change one pronunciation or text shard | Unchanged objects reused. No full-library re-download |
| A08 | New publication on the same site | Revalidate private HTML. Discover the new generation while old assets remain available. |
| A09 | Stale HTML or interrupted check | Reject a lower generation and keep the usable snapshot. |
| A10 | Server rollback | Old immutable assets remain available. Newer publication generation accepted |
| A11 | New release boots unsuccessfully | Bounded rollback/quarantine. No reload loop. Data preserved |
| A12 | Update during live gesture/audio/study | No interruption. Old page remains pinned. Next safe startup activates |
| A13 | Multiple clients with different releases and concurrent GC | No live dependency deleted. Orphan objects eventually removed |
| A14 | Repeat 100 small releases | Local storage converges to reachable assets, rollback and bounded staging. No version-cache duplication |
| A15 | Change the next card during prefetch | Prioritise the current card, then the next, before the rest of the round and forecast. |
| A16 | Slow network, fast swipes, optional audio absent | Study never blocks. Audio fails gracefully. Current work prioritized |
| A17 | Full download pause, kill, resume | Verified completed assets reused. Progress accurate |
| A18 | Wi-Fi, cellular and unknown transport | Block detected cellular by default. Check the unknown case separately. |
| A19 | Low quota mid-update/bulk, persistence denied | Old release stays usable. GC safe. Accurate degraded status |
| A20 | Missing cached resource, browser evicts origin | Repair online if possible. Honest offline failure if no local resources remain |
| A21 | Offline reviews, expired session, reconnect | Durable local outbox syncs idempotently. No lost or duplicated events |
| A22 | Worker caching bug fixed at stable URL | Browser discovers worker update. Repair without clearing personal data |
| A23 | App locks or OS suspends background work | Resume correctly on foreground. Never falsely claim bulk completion |
| A24 | Full library and range playback | Play downloaded Study clips offline on iOS and Android. Check Listen separately. |
| A25 | Account change and Admin access | Keep account data separate. Leave API calls and Admin requests out of the learner cache. |
| A26 | Installed PWA after updated manifest | Same app identity/start URL. No duplicate app or lost local data |
| A27 | Device benchmark, 60/120 Hz and reduced motion | Meet agreed performance budgets or record measured exceptions and remediation |
| A28 | Backend or local schema compatibility failure | Candidate blocked or safe fallback. No destructive rollback of user data |

## 15. Update rehearsal

Full uses [every listed production base](../../tools/release/upgrade-bases.json)
in both browsers, currently generations 3 through 9. The builds for 1 and 2
are unidentified. Preserve compatibility without claiming a run from them.

[The rehearsal](../../tests/upgrade/rehearsal.spec.ts) keeps one profile.
It opens offline, interrupts staging, exercises the old worker, takes the new
worker and release, checks sign-in, history and offline launch, then republishes
back and forward without a session. The newest base also exercises a worker
rollback. Keep the first failure and trace. Follow the [release procedure](../operations/deploy.md#the-update-rehearsal-decision-0108)
when the production list changes.
