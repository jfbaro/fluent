# Fluent: Cache, Offline-First & Release Management Specification

**Version:** 1.1 · **Date:** 2026-12-12 · **Status:** implementation-ready design baseline; validation on physical devices required

**Scope:** mobile-only learner PWA for iOS and Android; Cloudflare hosting/CDN, Workers and D1. The responsive administration application is independent and is not subject to the learner's offline guarantees. This specification is the source of truth for caching and release behavior, not a framework selection or UI redesign.

## 0. Implementation brief: read this first

Fluent is a mobile-only learner PWA. The responsive admin is separate. The goal is not merely to make HTTP requests faster: the installed learner must behave like a local application, even in airplane mode or on a badly congested connection. Never let a background network operation determine whether a cached card can be displayed or rated.

The owner chose a content-addressed architecture: the HTML is the only **routinely mutable static release entry point**, while published assets are immutable. Do not replace this with a network-first shell, an online version API, periodic wholesale cache invalidation, a cache-per-release containing copies of the entire library, or a framework's unmodified default service-worker configuration. A stable repairable service-worker script is a narrow proposed exception, not a second ordinary release pointer. Backend account and sync state are naturally mutable and are outside this static asset rule.

### Why this architecture exists

| Problem | Mechanism | Why it matters |
|---|---|---|
| Slow startup or no connectivity | Serve last committed local HTML immediately | A cached app should not pay network latency, even if a network is present. |
| Updating content without unnecessary traffic | Hash the bytes of each object | The URL itself tells us when the bytes changed; unchanged files require no validation request. |
| Rapid global publication | Purge only the HTML cache tag | The publisher controls visibility, not an arbitrary short TTL. Hot immutable objects remain cached. |
| New HTML references missing code | Stage missing mandatory dependencies before promoting HTML | Prevents an offline restart from landing on an incomplete release. |
| Old assets accumulate | Reachability-based cleanup | Reclaim files that no supported release or live session can use, not files that happen to be old. |
| Hundreds of MB of optional audio | Two-card lookahead or explicit bulk download | Fast first use, low data use, and offline coverage grows naturally. |
| Bad service-worker release | Independent stable script update route | The recovery mechanism cannot depend solely on executing already broken application HTML. |
| Loss of connectivity during study | Local SRS, transactional local progress and outbox | The learner's action must not depend on a remote write. |

### Reading and implementation order

Sections 1–5 define the invariants and storage model; 6–8 define startup and deployment; 9–11 define downloading, cleanup and recovery; 12–15 cover measurement, implementation and release gates. Section 16 links platform documentation. Appendix A explains failure scenarios and examples; Appendix B gives implementation checklists and operator runbooks. Normative requirements take precedence over illustrative pseudocode. A suggested threshold may be tuned with documented device evidence; the owner-defined behavior must not be changed silently.

## 1. Design principles and decisions

The architecture is deliberately simple: **immutable assets + mutable HTML + atomic HTML promotion + mark-and-sweep garbage collection.** Do not build a package manager, binary delta update mechanism or a separate release API unless a demonstrated requirement warrants it.

Normative terminology: MUST = mandatory; SHOULD = recommended unless a documented reason exists; MAY = optional. Numeric performance targets and operational defaults below are proposed starting values, not browser guarantees.

| Decision | Contract |
|---|---|
| Release authority | The HTML entry point is the only routinely mutable published learner release resource. |
| Static assets | Content-addressed immutable URLs; unchanged bytes retain the same URL across releases. |
| TTL | No time-based expiry of referenced assets in managed Cache Storage; maximum practical HTTP freshness. |
| CDN invalidation | Cloudflare Cache-Tag purge of HTML on publication, not periodic TTL expiry. |
| Manifests | Immutable PWA installation manifest and immutable build-generated release inventory, referenced by HTML. |
| Startup | Locally committed HTML and mandatory dependencies; no network dependency once offline-ready. |
| Activation | Stage changed HTML; obtain and validate missing mandatory dependencies; commit at a safe navigation boundary. |
| Downloads | Smart download by default; next two SRS cards; cumulative retention. Optional full-library download. |
| Bulk network policy | Wi-Fi only by default, configurable; explicit fallback on browsers that cannot identify Wi-Fi. |
| Storage | 500 MB target for managed offline content; engineer for 1 GB, subject to actual device capacity. |
| Cleanup | Reachability-based GC; keep current, previous healthy release, live sessions and staging assets. |
| Recovery | Stable independently updateable service worker URL; no forced clear of personal data. |

**Interpretation of HTML-only mutability:** the stable service worker script is a narrow infrastructure exception for emergency repair. API responses, authentication, sync data and mutable backend state are not static release assets and are outside that rule. Local committed HTML snapshots are individually immutable even though the public HTML URL is mutable.

**Defaults adopted where the owner has not explicitly resolved every detail:** all published textual flashcards for enabled study languages are mandatory offline data, while audio is optional in smart mode; activate at next safe startup/navigation, keep one previous healthy release, retain historical server assets indefinitely initially, and permit an existing local account to continue offline with later reauthentication. If the text catalog becomes unexpectedly large, reassess its packaging, not the offline-first promise. These defaults are reversible product decisions; do not silently change the two-card lookahead or Wi-Fi policy.

## 2. Guarantees and boundaries

- After the first successful offline-ready setup, Fluent MUST start and support textual study, SRS, translations, settings and durable local progress without connectivity. A first-ever visit on a device with no previously stored app cannot work offline.
- A slow or failing connection MUST NOT delay cached startup or ordinary card interactions. Optional audio that is missing MUST fail gracefully without blocking study.
- No interrupted download or incomplete update may replace the last usable local release. If storage is intact, losing network access at any update stage must leave a working release.
- A full-library offline claim applies only to the selected content inventory and language/audio variants actually verified locally. It does not include new releases not yet installed.
- Browsers may evict an origin, users may clear site data, and mobile OSes may suspend the app. No web architecture guarantees permanent local bytes or repairs an offline device remotely. Persistent storage reduces ordinary eviction risk but is not a reservation or backup.
- A learner who has insufficient storage for the minimum offline bundle can use online-only fallback, clearly labeled. Do not claim offline readiness in this state. Never silently force an already healthy installation into online-only operation for an update.

### 2.1 Clarify what “offline-first” guarantees

Distinguish three situations rather than using one misleading offline flag:

- **Offline-ready core:** installation and minimum textual content have completed; the user can launch, study, rate and persist reviews without any network. The adopted default is to install all published text for enabled languages, subject to the measured footprint.
- **Full offline library:** all optional audio in the selected inventory is present as well. A new publication or a language change can make this status temporarily incomplete without breaking the core.
- **Online-only fallback:** the device cannot durably store even the core, or setup was never completed. Explain the limitation and offer a retry. Do not describe this as offline-ready. If even the local progress store cannot accept writes, do not claim that reviews were saved.

**Why:** the lookahead buffer is a latency optimization, not a guarantee of unlimited offline audio. Two prefetched cards cannot cover an indefinitely disconnected session. Storing the much smaller text catalog locally separates that concern from the optional media download policy. An initial download is unavoidable on a fresh device; “zero network startup” applies to an intact, successfully prepared installation.

## 3. Resource model and HTTP/CDN policy

Example paths are illustrative; actual hostnames are deployment configuration. Prefer `learn.<domain>` and `admin.<domain>` as separate origins, plus a deliberate API routing policy. All resources needed for offline operation should be same-origin, or fetched with explicit CORS and verifiable responses. Use HTTPS.

| Resource | Example | Browser HTTP policy | Managed local policy | Edge policy |
|---|---|---|---|---|
| Public HTML | `/`, `/index.html` | `no-cache, max-age=0, must-revalidate` | Last committed snapshot, no TTL | Explicitly cache eligible, long TTL, tag `fluent-html` |
| Release inventory | `/releases/manifest.<hash>.json` | `public, max-age=31536000, immutable` | Cache-first | Long freshness |
| PWA manifest | `/assets/install.<hash>.webmanifest` | Same immutable policy | Cache-first | Long freshness |
| JS/CSS/fonts/icons | `/assets/app.<hash>.js` | Same immutable policy | Cache-first | Long freshness |
| Text catalog and indexes | `/content/en.<hash>.json` | Same immutable policy | Cache-first | Long freshness |
| Pronunciation audio | `/audio/<hash>.mp3` | `private, no-store`: the service worker's verified copy is the only one on the phone ([0250](../decisions/0250-download-library-in-parallel.md)) | Cache-first, optional by default | Worker keeps a public copy in the location's cache (Cache API) on a custom domain |
| Service worker | `/sw.js` | `no-cache, max-age=0, must-revalidate` | Browser-managed registration; not served by application cache | Bypass/revalidate |
| Worker implementation, if split | `/assets/sw-engine.<hash>.js` | Immutable | Browser-managed script dependency | Long freshness |
| Personal/auth/sync APIs | `/api/...` | `private, no-store` | No generic response caching; structured local data only | Bypass |
| Recovery route | Prefer separate unscoped origin | `no-store` | Never normal app-shell fallback | Bypass |

One year is a conventional practical HTTP max-age, not literal infinity. Cache Storage does not enforce HTTP freshness headers automatically. Fluent MUST NOT add expiration plugins, age-based eviction or periodic revalidation to verified referenced immutable resources. Browser and CDN evictions remain outside Fluent's control.

### 3.1 Cloudflare configuration

- Configure the **zone CDN cache** for public HTML with explicit cache eligibility (HTML is not generally cached by default) and `Cache-Tag: fluent-html`. Keep `/` and `/index.html` and any intentionally cached app-shell aliases under the same tag; preferably canonicalize to one entry URL. Do not cache arbitrary route/query variants or personalized HTML.
- Set independent browser and edge TTLs, e.g. browser revalidation headers as above and `Cloudflare-CDN-Cache-Control: public, max-age=2592000` (30 days, proposed fallback) or equivalent Cache Rules. Respect origin browser headers. The 30-day value is NOT a release timer; successful deployment purge is the release mechanism. No 12-hour expiry dependency. Edge retention is not guaranteed even with long TTLs.
- Configure immutable resource TTLs separately. Ensure actual delivered headers override platform defaults where necessary. Do not cache error, authentication, redirect-to-login or partial responses as normal assets. Disable any HTML/JS rewriting that breaks the release inventory or content hashes; verify actual response bytes.
- Use the zone purge API (`POST /client/v4/zones/{zone_id}/purge_cache`, body `{"tags":["fluent-html"]}`) with a narrowly scoped deployment secret, verify success and retry failures. Purge immutable assets only for exceptional operational issues; a changed asset requires a new URL regardless.
- **Important:** zone Cache-Tag purge, Workers Cache API and newer Workers-specific caching mechanisms are not automatically interchangeable. Choose the zone CDN path for HTML. If a Worker-specific cache is introduced, configure its own supported invalidation and verify semantics; do not assume zone purges reach it. Cloudflare Workers Static Assets may also have different defaults and version availability behavior. Prove end-to-end on the actual configured plan/hostname before production.
- Record `CF-Cache-Status`, `Age`, `ETag`, publication generation and release ID in deployment verification (not private user data). Validate from multiple regions when practicable. Purge is fast edge invalidation, not guaranteed instantaneous update of every device; offline clients update when connectivity returns and discovery runs.
- A Cloudflare purge does not delete browser HTTP cache or Cache Storage. Do not use it as a client cache-reset mechanism.

### 3.1.1 Concrete response and cache-rule contract

Illustrative headers at the origin (these are not a claim about an existing deployed configuration):

```http
# GET /: public release entry
Content-Type: text/html; charset=utf-8
Cache-Control: no-cache, max-age=0, must-revalidate
Cloudflare-CDN-Cache-Control: public, max-age=2592000
Cache-Tag: fluent-html
ETag: "publication-1042-<html-digest>"

# GET /assets/app.<sha256>.js: immutable object
Content-Type: text/javascript; charset=utf-8
Cache-Control: public, max-age=31536000, immutable
Cloudflare-CDN-Cache-Control: public, max-age=31536000

# GET /sw.js: independent repair channel
Content-Type: text/javascript; charset=utf-8
Cache-Control: no-cache, max-age=0, must-revalidate
Cloudflare-CDN-Cache-Control: no-store

# GET /api/me: private mutable state
Cache-Control: private, no-store
Cloudflare-CDN-Cache-Control: no-store
```

Use one canonical learner entry URL, preferably `/`. Redirect `/index.html` consistently or deliberately cache/tag both. Do not include unbounded query strings in release discovery. The install manifest must point to the canonical stable start URL. Preserve an intended route in the page rather than caching arbitrary personalized navigation responses. Do not return a public HTML response containing user data, a per-user CSRF token, an account-specific cookie, or an authorization-dependent payload. The public app shell must be safe to serve identically to every learner.

Configure a narrowly matched CDN cache rule for the entry path; a separate rule for known immutable object prefixes; explicit bypass for `/sw.js`, `/api/`, sign-in callbacks and recovery endpoints. Ensure overlapping rules cannot accidentally override the browser freshness headers. Use a separate origin for the admin if possible; do not apply the learner's cache rule to admin HTML or APIs. Reject unexpected path aliases and never cache 404/5xx/redirect responses as successful immutable assets. Set appropriate status-code TTLs to avoid a negative cache entry persisting for a newly uploaded object.

**Why not a 12-hour TTL?** It cannot guarantee timely publication, adds periodic origin traffic, and still does not fix already installed clients. Cache-Tag purge handles CDN visibility. A finite, long CDN TTL (30 days proposed) is only a fallback freshness limit, not a release workflow. It may be replaced with the maximum appropriate edge TTL once operational verification and purge reliability are proven. Browser HTTP freshness is intentionally independent: long-lived HTML in the unmanaged HTTP cache could obscure the new publication.

**Why not purge everything?** All assets under their immutable URLs remain valid regardless of which release references them. A whole-zone purge makes unrelated assets cold, increases origin traffic, and still does not clear Cache Storage on the phone.

Cloudflare can remove the tag header before delivering a response to the browser, so do not treat its absence in DevTools as proof that tagging failed. Verify at the origin and through a real purge test. Cache status may differ with tiered cache; validate the actual HTML publication ID, not just a single `MISS` status. Choose one supported cache mechanism for HTML and do not combine zone purge with a Worker-specific cache whose invalidation contract differs. On the actual hostname, test that a normal discovery request can benefit from the edge and that it sees the new generation after purge; `fetch` cache modes govern browser behavior and may also send directives affecting shared caches. If they defeat edge hits in the actual setup, adjust the discovery transport or cache rules without reintroducing a long browser freshness delay.

### 3.2 Content addressing

Use SHA-256 over the canonical emitted, decoded bytes of each asset; URLs may use sufficiently long collision-resistant digest prefixes (full digest in inventory). Fail a build on any URL collision with different bytes. Do not include release numbers, timestamps or random build IDs in individual asset names unless those bytes actually changed. Deterministic builds, stable chunk boundaries and canonical JSON serialization are required. Separate app shell, localized text shards and individual audio assets; avoid one monolithic audio archive that changes on a single edit. Compression at transport level may differ without changing canonical content hashes. Never hash transfer-compressed bytes unless that is the defined stored representation.

### 3.3 Granularity, deterministic builds and cache identity

Use full SHA-256 in the release inventory and prefer full digest URLs unless there is a documented reason to truncate. Canonical URL identity includes the origin and exact path; no ad hoc query cache busting. Stable asset paths should not include publication IDs or a deploy-specific directory. The same audio bytes must map to the same key even if two cards or two accent entries reference them. If changing the extension, content type or representation would change interpretation of bytes, treat that identity consistently and do not alias incompatible representations.

Suggested object granularity: code chunks determined by stable module boundaries; one pronunciation file per distinct encoded clip; textual data in deterministic, moderately sized shards; translation packs separated only where that reduces useful transfers. Avoid splitting into thousands of tiny text HTTP requests, but also avoid a single large mutable catalog blob containing every pronunciation. Measure the actual catalog and report the number and size distribution of resources at build time.

The content publisher should generate stable card IDs independent of spelling corrections, regenerated recordings and release identity. Sort keys and collections deterministically where ordering has no semantic meaning. Lock the toolchain; remove accidental build timestamps, random IDs and changing banners. A change to a shared runtime or generated import map may genuinely cascade into other chunks; the contract is zero re-download for **identical bytes at identical canonical URLs**, not a promise that modifying one line can never alter multiple emitted files.

**Why:** content hashes are both an identity and an inexpensive change detection strategy. The manifest tells the client precisely what it needs; the URL tells it whether those bytes are already present. No file timestamp comparison, binary patch format or per-device release inventory is needed on the server.

## 4. Manifests and HTML release identity

Two distinct manifests are required:

1. **Web App Manifest**: installable application identity, stable `id`, `start_url`, `scope`, `display: standalone`, name and versioned icons. Its URL may be content-addressed; do not change the installed app identity or start URL across releases. Test actual manifest update and identity behavior on Safari and Chrome; OS-level icon/name updates are browser-controlled and are not required for atomic app updates.
2. **Release manifest**: build-generated inventory with required dependency closure and optional downloadable content, hashes, sizes, compatibility metadata and content mapping. HTML is the only published mutable pointer to this inventory. No separate mutable latest-version endpoint is needed.

Example HTML (illustrative):

```html
<meta name="fluent-publication" content="1042">
<meta name="fluent-release-manifest" content="/releases/manifest.7c0a.json">
<link rel="manifest" href="/assets/install.44ad.webmanifest">
<link rel="stylesheet" href="/assets/style.b2e1.css">
<script type="module" src="/assets/app.19f0.js"></script>
```

Example release inventory (abbreviated hashes; actual build must emit full SHA-256 values):

```json
{
  "schema": 1,
  "releaseId": "r-7c0a",
  "minWorkerProtocol": 1,
  "localDataSchema": {"readMin": 1, "readMax": 2, "write": 1},
  "apiContract": 1,
  "assets": [
    {"url":"/assets/app.19f0.js","sha256":"...","bytes":84210,"kind":"script","required":true},
    {"url":"/content/en.3e91.json","sha256":"...","bytes":120340,"kind":"text","required":true},
    {"url":"/audio/4f11.mp3","sha256":"...","bytes":28410,"kind":"audio","required":false}
  ],
  "cards": [{"id":"card-123","audio":{"us":"/audio/4f11.mp3"}}]
}
```

Inventory can reference immutable sub-manifests or content shards; their full transitive closure is needed for GC and full offline claims. Required dependency closure MUST include all executable and lazily imported modules, CSS dependencies, fonts, localization, offline fallback UI, SRS logic, textual catalog and indexes needed for promised offline functionality. Do not infer dependencies by scraping HTML alone: use build graph metadata. Required assets may not depend on mutable API responses to render offline. Optional network-only features must be explicitly declared.

Avoid circular hashing: HTML references the manifest; the manifest must not include the hash of that exact HTML or its own hash. Use a separate local HTML digest to identify snapshots. Use monotonically increasing **publication generation** in HTML, distinct from immutable release identity, so a server rollback can republish older release assets as a newer publication. Reject stale candidate generations; serialize concurrent publishes. Build/deploy provenance and HTTPS are the trust boundary; hashes verify consistency, not authenticity against a compromised publisher.

### 4.1 Manifest requirements that the build must enforce

- Every required or optional resource has a canonical URL, full SHA-256 digest, decoded byte length, resource kind and expected MIME type. The same URL cannot occur with conflicting metadata. Bound object sizes, manifest nesting, number of entries and total claimed bytes before downloading; malformed or cyclic graphs are invalid.
- Record app/worker protocol compatibility and local data schema compatibility; do not treat an ordinary version string as a compatibility check. Separate publication generation (ordering) from immutable manifest identity (content). The generation must be encoded and compared without precision loss.
- Required content is the complete offline runtime dependency closure, not just HTML's direct script and stylesheet links. Include static imports, dynamic chunks needed offline, CSS URLs, web fonts, offline error UI, textual shards and indexes. Optional media references must be reachable through the manifest even if not yet downloaded.
- The HTML should embed or reference the full manifest digest, allowing the worker to validate the exact inventory before trusting its contents. The manifest must not include itself or the exact HTML that references it; store HTML's local digest separately. Build-time HTML, inventory and emitted assets must be validated together.
- Web App Manifest identity (`id`, scope, start URL) must stay constant. Changing the URL of the versioned manifest is not intended to create a new installed application. Platform handling of metadata changes is not fully controlled by Fluent; test installed contexts. If a browser proves to require a stable installation manifest URL for reliable identity/metadata updates, document that as a separate compatibility exception and obtain approval rather than silently violating the stated architecture.

**Why two manifests?** The browser's installation manifest is an OS integration contract, not a dependency lockfile. The release manifest provides the information necessary to validate an update before activation and to determine which objects are still reachable during cleanup. Parsing the HTML alone cannot reliably reveal dynamic imports, localized content and audio references.

## 5. Local storage and responsibilities

| Store | Contents |
|---|---|
| Cache Storage `fluent-assets-v1` | Single shared verified immutable asset pool, keyed by canonical URL. |
| Cache Storage `fluent-html-v1` | HTML snapshots stored under unique internal keys, never overwrite active snapshot in place. |
| IndexedDB `fluent-release` | Active and previous pointers, staged release records, verification journal, GC leases, download state, manifest references. |
| IndexedDB `fluent-user` | Account-scoped settings, SRS state, progress, hidden cards, pending sync outbox. |
| Memory | Current card, next two cards' lightweight presentation state, short-lived in-flight request map. |

Names and database separation are implementation defaults. Cache Storage is the durable resource authority; ordinary HTTP cache is opportunistic and may contain duplicate bytes outside application control. Do not use `localStorage` for assets or progress. If indexing text in IndexedDB, treat it as a derived representation and avoid needless duplicates. Prefer small independently recoverable transactions. No global deletion of origin storage. Maintain stable per-card IDs across content revisions so updates do not reset SRS or hidden preferences.

### 5.1 Minimal durable metadata model

Implement the equivalent of the following records; physical IndexedDB stores and exact naming are not prescribed:

| Record | Key | Essential fields |
|---|---|---|
| Release registry | Snapshot ID / HTML digest | Publication generation, manifest digest, state, required asset set or manifest reference, compatibility, health status |
| Release control | Singleton | Active snapshot, previous healthy snapshot, highest valid publication observed, root generation, pending boot state |
| Asset verification | Canonical URL | Digest, decoded bytes, validated MIME, verification state |
| Download jobs | Asset URL / target | Priority, consumer leases, retry state, desired inventory; reconstructible from manifests |
| Client pin | Client identity | Snapshot ID, lifecycle state; conservative retention when uncertain |
| User data | Account + stable card ID | SRS state, review events, hidden status, preferences |
| Sync outbox | Account + operation ID | Payload, ordering/causal metadata, retry/acknowledgment state |

Publication observation and activation are separate. Do not reject a valid retry merely because its generation equals the highest observed generation; reject a lower generation from a stale edge unless using a local rollback path, and do not accept a different HTML body for an already assigned generation. Local rollback must not decrease the observation high-water mark. A server rollback uses a new, greater generation with the previous asset graph.

Cache verification metadata is a hint unless the corresponding Cache Storage entry exists. If the asset store exists but verification metadata is lost, revalidate the existing bytes before resorting to a network download. If metadata exists but bytes are missing, mark the object absent. Always write and verify resource bytes first, then journal their successful presence. Keep account data separate so repairs and GC cannot accidentally wipe study history.

**Why Cache Storage rather than localStorage?** localStorage is synchronous, string-only and too limited for hundreds of MB of audio. Cache Storage naturally stores HTTP responses, while IndexedDB supports transactional structured records. The browser's ordinary HTTP cache may accelerate misses but is not an offline correctness guarantee. Do not replicate all audio into IndexedDB or store base64 strings unnecessarily.

## 6. Service worker and startup

Keep `/sw.js` stable across all normal releases; do not register a different URL per HTML version. Register with the intended learner scope and `updateViaCache: 'none'`. Prefer a small release-independent worker, optionally referencing a hashed engine; it must have an independent browser update path. Avoid shipping worker changes on every content deployment. Worker updates use normal browser lifecycle; coordinate activation with live clients and supported protocol versions. Do not unconditionally call `skipWaiting()` or `clients.claim()` to force incompatible code onto a live session. If used for controlled recovery or first install, test compatibility and safe activation.

### First-ever visit

1. Fetch public HTML and app resources normally over HTTPS; render useful UI without waiting for optional audio or full-library setup.
2. Register worker and stage/verify mandatory offline assets. Reuse immutable responses already obtained during first render when possible; verify their Cache Storage writes before counting them as durable.
3. Commit initial HTML only when required assets and local schema are ready; wait for actual service-worker control before claiming offline readiness. Show lightweight setup status if interrupted. Resume missing resources on the next online visit.
4. Request persistence when appropriate, using `navigator.storage.persisted()` / `persist()` if available. Denial is nonfatal.

### Every subsequent startup

1. Service worker navigation handler reads committed pointer, returns cached HTML immediately. No network race or network timeout before choosing the local healthy release.
2. Immutable requests: return a verified local asset; on cache miss attempt fetch and persist with validation. Never fall back to HTML for asset requests.
3. Restore local account/session/SRS state and render first interactive card. No authentication refresh, CDN revalidation, telemetry, sync, audio prefetch or update discovery on the critical path.
4. Once the UI is interactive, schedule HTML update discovery, sync and next-two-card prefetch independently. Recheck on foreground/resume, reconnect and a reasonable bounded cadence during long sessions (proposed 5 minutes, configurable internal default). Coalesce duplicate checks and apply backoff. This cadence is not an asset TTL.

Discovery MUST explicitly bypass the service worker's navigation fallback: a worker-initiated fetch of the canonical public HTML, using a controlled fetch policy such as `cache: 'no-cache'` and a distinct internal code path. A client fetch of HTML must not accidentally read its own committed snapshot. Validate response content type, status, origin, publication and manifest pointer. An unchanged candidate is a no-op; conditional HTTP revalidation may return unchanged content. Check actual Cloudflare request semantics; avoid random query-string cache busting or unintentionally bypassing the tagged edge cache. Use bounded network timeouts and backoff only for background work. `navigator.onLine` is a hint, not proof of connectivity.

### 6.1 Request routing contract

The worker must classify requests before applying any cache strategy. Never apply generic cache-first or app-shell fallback to all requests.

| Incoming request | Route behavior |
|---|---|
| Learner navigation within declared app routes | Resolve locally committed snapshot and pin it for this navigation; if unavailable, attempt controlled recovery or online initial setup. |
| Declared immutable GET | Verified local hit; otherwise coordinator fetches the canonical full object and persists it when valid. |
| Declared media GET with Range | Serve valid byte range from full cached object, or obtain full object through coordinator if online. |
| API, account, auth, non-GET mutations | Normal network or explicitly owned outbox logic; never public asset cache. |
| `/sw.js`, recovery and unknown paths | Exclude from app-shell fallback and asset storage; route according to explicitly defined network policy. |
| Unexpected HTML or asset request | Fail safely; do not cache an arbitrary response as a trusted dependency. |

Use the service-worker fetch handler only for controlled clients. Browser script-update requests are handled by the platform, not by the normal application asset fetch path. Prevent recursive discovery: when checking the origin HTML, issue the network fetch from the worker's explicit discovery code rather than navigating the learner or fetching the locally intercepted shell from the page. No random query parameters are necessary.

Cache hits must not trigger background network revalidation of immutable objects. Avoid global cache scans, bulk hashing, remote feature flags, fresh login calls, eager audio decoding or unnecessary JavaScript work before first interactive render. Keep required startup code small and measure the first useful screen, not just a splash screen.

**Why not normal stale-while-revalidate for HTML?** A conventional implementation writes a new network HTML response directly into its cache when it arrives. That is unsafe here because the new file may refer to a script that is not yet available offline. Fluent uses cache-first committed HTML plus an asynchronous staged update, not an unconditional stale-while-revalidate write.

### 6.2 Media specifics: full objects and Range requests

HTML audio elements may request only a byte range, particularly on mobile browsers. The cache's canonical entry must contain the complete validated `200 OK` object, not a `206 Partial Content` fragment. For supported single ranges return the appropriate `206`, `Content-Range`, `Content-Length`, `Accept-Ranges` and media type based on the complete locally stored body. Return `416` for an unsatisfiable range with the correct total length; handle or safely reject unsupported multi-range cases as appropriate. Strip or normalize transfer-encoding/content-encoding metadata when constructing a sliced decoded response so the returned headers describe the actual bytes. Use an established range utility (for example Workbox's range-request helper) if it meets tests, without adopting unrelated framework caching defaults.

Prefer same-origin media, configure the player for the required CORS mode if necessary, and test actual offline playback on Safari and Android Chrome. Fetch whole audio objects proactively, not by waiting for the browser to assemble streaming range requests. Avoid holding hundreds of decoded audio clips in RAM. Playback, slow-speed pronunciation and missing audio must not block swipe or SRS actions.

**Why:** a successful network playback can hide a broken offline media cache. A byte-range test in airplane mode is therefore part of the release gate.

## 7. Atomic HTML promotion

No binary patching is required: a new HTML document with new immutable references already expresses the delta. Atomic promotion is the one additional requirement necessary to prevent an offline restart from using incomplete HTML.

```mermaid
flowchart TD
 A[Serve committed HTML immediately] --> B[Check public HTML asynchronously]
 B --> C{New valid publication?}
 C -- No --> A
 C -- Yes --> D[Stage HTML and inventory]
 D --> E[Reuse verified cached dependencies]
 E --> F[Download missing mandatory dependencies]
 F --> G{All verified and compatible?}
 G -- No --> H[Keep active release; resume later]
 G -- Yes --> I[Wait for safe navigation boundary]
 I --> J[Commit active pointer in IndexedDB]
 J --> K[Boot new release and acknowledge health]
 K --> L[Collect unreferenced assets]
```

### State machine and commit procedure

- States: `DISCOVERED → STAGING → READY → ACTIVE_UNCONFIRMED → HEALTHY`; failure before commit leaves old active pointer intact; failed candidate is retryable or quarantined depending on cause.
- Stage HTML under its digest, fetch inventory, verify manifest digest and parse with schema/size limits. Validate full required dependency graph, origin and supported types. Reject unsupported worker protocol, unsafe data schema or API incompatibility. Stage only missing mandatory bytes. Optional audio cannot block activation. Do not mistake cached HTTP responses for durable local writes.
- Fetch each missing asset, validate HTTP success/full body, expected MIME, length when reliable and SHA-256; store only after verification. Browser decompression means validate canonical bytes; avoid relying on `Content-Length` alone. Reject opaque, unexpected redirect, 206, error and truncated responses for full-file writes. Use full verified objects, and satisfy media byte ranges locally if required by the tested audio player.
- Use one shared coordinator with serialized release mutation and GC. In a single IndexedDB transaction recheck candidate generation, recorded readiness and schema, then update `active`, `previousHealthy`, and activation state. New release becomes visible to new navigation only. Running pages remain pinned to the release they loaded until reload/close; do not hot-swap their module graph.
- Prefer next safe startup/navigation; never interrupt a live gesture, audio playback or study session. When applying a new release, flush durable progress first. Do not require a user confirmation for ordinary releases.
- Cache Storage and IndexedDB cannot participate in one cross-store transaction. Persist assets first, commit metadata last, and reconcile actual storage on restart. GC cannot delete staged/active bytes between validation and commit. A crash before commit leaves reusable staged assets; a crash after commit before health acknowledgment is recoverable. Do not hold a transaction open across network awaits.
- New release health acknowledgment requires first interactive study screen, usable data schema and essential local reads. If a controlled boot fails, fall back to the previous compatible healthy release and quarantine that candidate to avoid endless reload loops. Use a small worker-independent or embedded boot/recovery signal, persisted attempt counters, and bounded retries; distinguish ordinary mobile suspension from actual boot failure. Proposed threshold: two observed failed boots, or explicit fatal boot error. Reconcile lost snapshots or missing dependencies; repair online or display an honest recovery state if no complete local release exists.
- Database changes must be additive/backward-compatible through the rollback window. Destructive migrations cannot happen before old readers are retired. If compatibility cannot be preserved, require a separately reviewed migration and recovery design. Do not revert user progress when rolling back code.
- If the user had full offline audio, reuse all existing audio and schedule missing audio from the new inventory under their download/network settings; indicate when the updated library is no longer fully downloaded. Retain previously usable audio while referenced; never claim new audio is available before verification. A release must not force an audio bulk download to become active.

### 7.1 Commit and crash invariants (implementation pseudocode)

```text
prepare(candidate):
    validate HTML generation, digest and manifest pointer
    persist candidate snapshot under its own unique key
    resolve and validate the complete required graph
    register candidate as a protected GC root before downloading objects
    for each missing required object:
        coordinator.obtainAndVerify(object)
    verify actual presence of required objects and candidate HTML
    record READY with compatible schema and root generation

activate(candidate):
    require safe navigation boundary and no unresolved incompatible boot
    acquire short release/GC mutation lease (with fencing)
    recheck candidate identity, READY state, protected roots and compatibility
    transaction(releaseRegistry, releaseControl):
        preserve last HEALTHY rollback target
        set active = candidate.snapshotId
        set candidate.state = ACTIVE_UNCONFIRMED
        increment rootGeneration
    release lease
    # Existing pages continue their original snapshot.
    # Next navigation selects the newly committed snapshot.

acknowledgeHealthy(snapshot):
    verify message belongs to a client actually booted on snapshot
    transaction:
        only acknowledge if snapshot is the expected active candidate
        mark HEALTHY; record successful boot
    schedule GC after all protected roots are established
```

Do not promote a second candidate over an unresolved active-unconfirmed candidate unless the same operation preserves the last known healthy fallback and defines how the pending boot is superseded. Do not let an old page's delayed health message mark a different release healthy. Use a stable recovery signal that runs before the main module where possible and a watchdog that observes real boot failures rather than assuming a missing heartbeat means a crash. On startup, inspect the selected HTML snapshot and known metadata; if a required asset is found missing during boot, use a compatible previous release if intact, or repair online. A full inventory hash scan on every launch is unnecessary and incompatible with the latency target. Storage eviction can always defeat local atomicity; the guarantee is against partial updates while protected bytes remain intact.

If a new build has a fatal JavaScript error despite all bytes being correct, roll back executable assets, not user data. Quarantine that specific failed publication; a later valid publication or explicit operator recovery may retry. The local high-water generation must still block stale CDN responses. Keep rollback protection until the new release is acknowledged healthy and one previous healthy release remains protected.

**Why the extra pointer?** HTML is already the server's release pointer. A local snapshot pointer is just the minimal durable mechanism for changing which HTML document the worker serves in one commit while keeping the old document. No cross-store transaction exists; ordering writes and retaining both graphs is what makes interruptions recoverable.

## 8. Incremental build, deployment and server rollback

Expose one operator workflow (e.g. `npm run release:publish`, actual command to be implemented) that executes the following idempotent steps:

1. Reproducible build, tests, content hashing and dependency inventory generation. Diff inventory versus stored hashes; report changed bytes, missing objects and mandatory versus optional sizes. Fail on missing dependencies or changed bytes under an existing URL.
2. Upload missing immutable objects and immutable manifests to an origin that retains historical versions. Recommended Cloudflare-compatible option: R2-backed immutable object namespace served through a suitable CDN route, or another durable equivalent. Do not assume Workers Static Assets keeps every prior asset reachable after deploying a new asset set.
3. Verify new and old referenced assets are reachable, have correct headers, and match hashes. Apply compatible backend changes first (expand/contract). Store release metadata and previous HTML for rollback.
4. Publish new canonical HTML **last** in one authoritative origin commit. Serialize publication (single deployment writer or transactional/CAS generation mechanism). Do not distribute competing mutable pointers via eventually consistent stores without a defined consistency strategy.
5. Purge `fluent-html`, verify API success and fetch canonical HTML through CDN to confirm publication generation, new manifest and sample dependencies. Retry/alert on failure; do not report deployment successful before verification. Verify `/sw.js` separately if changed.
6. Monitor errors, update readiness and compatibility. A rollback republishes previous known-good HTML with a newer publication generation, purges the tag and verifies availability. Clients adopt it using the same atomic process. Do not mutate old asset bytes or purge everything. Backend rollback needs its own compatibility checks.

Initially retain old immutable server assets indefinitely. Introduce server GC only with an explicit supported-client lifetime, rollback retention, offline-client compatibility and usage evidence. Never remove historical objects simply because the newest HTML does not reference them. Prevent stale HTML/asset skew during deployment and rollback.

**Expected transfer:** if only one JS chunk changes, an already healthy device downloads new HTML, new inventory and that chunk (plus any other genuinely changed dependencies). Unchanged verified assets generate zero content-network requests. A no-op build should publish nothing or reuse all immutable objects. Content updates may change the affected shard, not the entire library. Initial install naturally downloads mandatory assets once.

### 8.1 Recommended Cloudflare deployment shape and operator contract

Recommended starting topology, pending repository/hostname/plan verification: use a durable immutable object namespace (R2 or equivalent) behind the zone CDN, a canonical public HTML origin with serialized publication, Workers for application APIs, and D1 for account/progress data. Static learner assets may be served via the same learner origin through an appropriate routing layer. Ensure the HTML path actually traverses the intended CDN cache; returning a response directly from a Worker is not, by itself, proof that the zone cache stores and tags it. R2's direct API consistency does not eliminate stale custom-domain CDN responses. Use direct origin verification before publishing, then real CDN verification after purge.

Illustrative deployment interface (command names are proposals, not existing repository commands):

```sh
npm run release:plan     # build; show missing objects, bytes, compatibility and diff
npm run release:publish  # upload -> verify -> publish HTML -> purge -> verify
npm run release:verify   # assert canonical generation and headers through CDN
npm run release:rollback -- --release <known-good-id>
```

The CI pipeline may issue the following API request only from a protected environment, with an appropriately scoped token. No Cloudflare token belongs in frontend JavaScript, a manifest, logs, or the repository.

```sh
curl --fail-with-body --silent --show-error \
  -X POST "https://api.cloudflare.com/client/v4/zones/${CF_ZONE_ID}/purge_cache" \
  -H "Authorization: Bearer ${CF_PURGE_TOKEN}" \
  -H 'Content-Type: application/json' \
  --data '{"tags":["fluent-html"]}'
```

Parse the response's success flag in addition to checking HTTP status; retry with backoff under documented rate limits. Record generation, release digest, previous generation, deployment state and verification outcome. If publication succeeded but purge failed, report `PUBLISHED_PURGE_PENDING`, retry the purge idempotently, and do not allocate another generation just to retry. If two pipelines race, serialize origin publication; once a newer generation exists, an older pipeline must not overwrite it. A stale in-flight CDN response may race with publication/purge; verify generation again and repeat targeted purge if needed. Do not promise strict simultaneous worldwide adoption.

**Why publish HTML last?** A first-time visitor or an existing client checking for updates may see the new entry point immediately. Uploading and verifying all referenced objects first prevents the server itself from advertising an incomplete release. Retaining older objects prevents the opposite problem: a device pinned to an older HTML may legitimately request optional audio days or months later.

## 9. Smart downloads and full-library downloads

### 9.1 User-facing contract

Settings must expose two simple choices, not internal cache terminology:

- **Download as I study** (default): “Automatically keep your next cards ready. Previously downloaded pronunciations remain available offline.” All textual content is already available locally after setup. Audio not yet downloaded requires connectivity.
- **Download everything**: “Download the remaining learning material and pronunciation audio for use without an internet connection.” Display measured remaining download size, progress and ability to pause/resume or return to smart mode. Switching modes does not delete valid cached content or redownload it.

Bulk downloads default to Wi-Fi only, configurable to allow mobile data. This restriction applies to bulk optional downloads, not essential app operation, sync or the immediate smart study pipeline. Respect data-saving hints when available. Show total and downloaded bytes from verified inventory and cache state, not merely scheduled or transferred bytes. The target inventory must include the enabled languages and required US/UK variants; shared audio hashes count only once. When switching languages or published inventory, recalculate readiness and remaining bytes.

### 9.2 Wi-Fi detection contract

The Network Information API is not consistently available on iOS Safari or Android Chrome; even where available, `effectiveType` describes estimated connection quality, not Wi-Fi versus cellular. Do not infer Wi-Fi from speed, RTT, IP address or `navigator.onLine`.

| Connection evidence | Wi-Fi-only setting | Any-network setting |
|---|---|---|
| Reliable Wi-Fi indication | Run bulk queue | Run bulk queue |
| Reliable cellular indication | Pause bulk queue | Run bulk queue |
| Unknown transport | Pause automatic bulk queue; allow explicit user-authorized session download | Run bulk queue |
| Offline / request failures | Pause and retry on recovery | Pause and retry on recovery |

On unknown transport, use a clear message: “Fluent can't detect Wi-Fi on this device. Connect to Wi-Fi and start the download, or allow downloads on any connection.” A one-time override must warn that mobile data might be used, be scoped to the current foreground download session, and expire on restart or detectable connectivity change. On a platform without transport-change signals, it is impossible to guarantee that a manually authorized session stays on Wi-Fi; disclose this in the settings/help. Strict Wi-Fi-only operation with zero exceptions on unsupported devices necessarily means no automatic bulk download. This is a platform limitation, not an implementation defect.

### 9.3 Sliding window: two-card lookahead

**Amended by [0148](../decisions/0148-extra-rounds.md).** Throughout this specification the two-card
audio window becomes up to ten upcoming cards, with the next round requested when three cards remain.

Use a proven architectural pattern (bounded lookahead prefetching with a priority queue and cumulative cache), not a complex predictive ML model. The SRS scheduler is the authority for upcoming cards. It must expose a read-only preview that does not mutate review history, due dates or random sequence state. The default lookahead is exactly **two upcoming cards**, excluding the current card. No automatic larger window is required in v1.

When study starts, a card is shown, a rating is committed, a hidden card is restored, the queue changes, the app resumes, connectivity recovers, or the learner changes language/audio settings:

1. Compute current card and next two likely cards from the active local SRS queue. Recompute after every answer; do not assume sequential card IDs or fetch arbitrary deck order.
2. Resolve card dependencies through the active inventory. Text and local indexes are already present. Resolve only enabled pronunciation assets, in the preferred playback order.
3. Check verified local cache availability and existing in-flight requests. If present, perform no network fetch. Otherwise enqueue by priority.
4. Allow the current card to render and all gestures to complete immediately; download audio and next-card assets asynchronously. Prepare lightweight presentation state for the next cards, without keeping large decoded audio buffers or multiple heavyweight views in memory.
5. Persist successfully verified resources. Advance the window when the learner advances. Keep all valid previously downloaded assets, even when they fall outside the window.
6. Demote obsolete speculative requests if the SRS prediction changes; cancel only when useful and no active consumer or release requires the object. Completed valid assets remain reusable.

```text
onStudyQueueChanged(queue, activeRelease):
    wanted = dependencies(queue.current, queue.peek(2), activeRelease)
    coordinator.reprioritize(wanted)
    for asset in wanted ordered by current, next1, next2:
        if verifiedCacheHas(asset): continue
        coordinator.request(asset, priority(asset))  # deduplicated
    coordinator.pumpWithoutBlockingUI()
```

### 9.4 Shared download coordinator

Both modes and the updater MUST use one logical coordinator and one shared asset store. Centralize request deduplication by canonical URL/hash. Use a service-worker-backed coordinator or a recoverable shared lease protocol; in-memory promises alone cannot deduplicate across independent browsing contexts or process restarts. A redundant network attempt after a crash is acceptable; storing different bytes at the same hash is not. Do not make the first interactive render wait for the coordinator's full inventory scan.

| Priority | Work |
|---|---|
| P0 | Current screen/card and user-requested audio; recovery of mandatory resources |
| P1 | Next upcoming card |
| P2 | Second upcoming card |
| P3 | Mandatory update staging |
| P4 | Full-library optional background downloads |

**Amended by [0250](../decisions/0250-download-library-in-parallel.md).** P0 to P2 have six fetches of their own that background work never takes. Update staging (P3) and bulk jobs (P4) share a window that starts at 64 fetches, halves when a fetch fails or takes longer than 15 seconds, and grows by one with each file that arrives, never below four. A round of Download library that ends with files missing while the phone is online starts again by itself, up to five rounds that bring nothing, each after a longer wait; a round takes only files that are not verified yet. Verification records are written a quarter of a second at a time in one transaction. (Before 0250: six fetches, at most four for background work, [decision 0073](../decisions/0073-getting-the-most-from-http3.md); the first design started with three, which suits HTTP/1.1, while HTTP/2 and HTTP/3 carry all of them on one connection.)

```mermaid
sequenceDiagram
    participant SW as Service worker
    participant Edge as Cloudflare location
    participant W as Worker
    participant D1
    participant R2
    SW->>W: GET /audio/a (session cookie)
    W->>D1: session lookup, once
    W-->>SW: clip + one-hour recordings pass (cookie)
    par up to 64 at once
        SW->>W: GET /audio/b (pass)
        W->>Edge: cache match, custom domain only
        alt kept at this location
            Edge-->>W: clip
        else first request here
            W->>R2: get
            W--)Edge: keep a copy (public, no cookie)
        end
        W-->>SW: clip, private, no-store
    end
    SW->>SW: verify SHA-256, Cache Storage, verified record in a batch
```

Send each fetch with a priority hint (high for P0, low for P3 and P4) that the browser passes on as an HTTP priority. Confirm on physical devices. Bound queues and memory usage; avoid large synchronous hashing or JSON parsing on the UI thread. Prefer small objects, asynchronous hashing and worker execution. A user-requested audio resource may join an existing download at higher priority. Avoid starvation: allow bounded progress for an update when urgent work is satisfied, without disrupting study. Independent background sync should have its own bounded policy and never compete unnecessarily with startup.

Network policy: use real fetch outcomes, not just connectivity events; transient errors retry with exponential backoff and jitter (suggested 1s, 2s, 4s up to 60s foreground, slower repeated retries thereafter). Honor `Retry-After` for rate limits, stop permanent 4xx/integrity failures and report diagnostics; a missing published immutable object is a deployment fault. Use timeouts and abort signals, prioritizing foreground demand over optional downloads. Do not spin retry loops offline. Persist enough progress to resume after process termination. Recompute cache misses rather than trust a stale completed flag. No support for byte-range resumption is required initially for small audio files; resume at object boundaries.

**Background means asynchronous while execution is available.** Do not depend on Background Fetch, Background Sync, periodic background sync, network-information support, or continued service-worker execution after app closure/lock. `event.waitUntil()` can extend an event but does not grant indefinite OS execution. Resume on next launch/foreground/reconnect; do not promise OS-level background completion. Pause and resume must be safe under arbitrary mobile suspension.

### 9.5 Scheduler detail and worked example

The lookahead algorithm is a bounded sliding window over the local SRS queue, not sequential card IDs. It is intentionally fixed at two upcoming cards for the initial implementation. Do not prefetch a larger speculative window without owner approval or measured evidence that the policy should change.

Example: card A is currently displayed, B and C are predicted next. A's audio is cached, B's US pronunciation is cached, B's UK pronunciation is missing, and both C pronunciations are missing. Enqueue only the missing enabled resources, prioritizing B then C. If the user rates A as hard and the SRS recomputes the queue to D then B, promote D's assets and demote obsolete C requests. If an already active C fetch is nearly complete and does not delay D, it may finish; do not throw away validated bytes. A subsequent request for B joins the existing in-flight promise or uses its stored response. If the network disappears, A, B, C and D text can still be studied; only absent audio is unavailable. The queue must not change the SRS's pedagogical ordering merely to favor cached audio.

Full download mode uses the same coordinator. Build the missing-object set from the active inventory; schedule in small batches at P4 while leaving priority capacity for immediate user work. On pause, stop admitting optional jobs and cancel only where safe. On resume, recompute the missing set. Switching back to smart mode stops bulk scheduling, preserves completed assets and keeps the two-card lookahead active. A new release changes the desired inventory; completed shared hashes remain valid.

Track progress in unique verified bytes, not raw transferred bytes or number of requests. Show the estimated remaining transfer and actual verified offline coverage separately if transport compression makes them differ. A zero remaining value is only valid if all target objects exist and are verified. No percentage should be based on queued work. Do not block the user with a download modal or ask repeatedly for Wi-Fi permission. Bulk jobs should run only while execution is available and the applicable permission is valid.

**Why a common coordinator?** Without it the update engine, bulk downloader, audio player and prefetcher can all download the same clip concurrently, waste radio and battery resources, or overwrite one another's metadata. A common cache key and admission policy solve this once. Favor a small in-flight map and a recoverable shared mutation protocol; do not introduce distributed infrastructure on the server for a local queue.

## 10. Storage budget and garbage collection

### 10.1 Capacity

500 MB (decimal) is a target, not a guaranteed reservation; the implementation should handle at least 1 GB on capable devices. Modern browser quotas may be much larger but actual availability and eviction vary. Use `navigator.storage.estimate()` where available as an estimate only; it includes origin-wide usage. Request persistent storage and record whether granted. Handle `QuotaExceededError` and failed Cache Storage/IndexedDB operations explicitly. A successful write, not a quota estimate, is the proof of availability.

Before staging an update or bulk downloading, estimate bytes missing from the shared cache, metadata overhead and safety headroom (proposed greater of 20 MB or 10% of the proposed additional bytes). Download library makes this check before it starts and, when the phone is short, says how much to free instead of starting ([0250](../decisions/0250-download-library-in-parallel.md)). Include coexistence of old/new required resources and protect space for user progress. Do not allocate a second full library for every update. Avoid downloading the entire library on initial startup. Prefer compressed speech audio and compact deterministic text shards; measure actual footprint before selecting final codec/bitrate. Validate audio playback and byte-range handling on both mobile browser engines.

When nearing the budget or experiencing quota failures:

1. Stop optional bulk work; collect unreachable assets first.
2. Discard failed/abandoned staging assets not reachable from any protected root.
3. Retry the required write. If needed, reclaim optional audio, oldest/least-relevant first, excluding current and next two cards, active playback and explicitly pinned downloads where possible. Avoid deleting a user's full offline library silently: mark degraded availability and explain why before elective removal; if emergency reclamation is essential, disclose the change.
4. Retain required app/text and user data. If the new release cannot fit, defer activation and keep the working release. If even minimum initial offline setup cannot fit, offer online fallback and a retry after freeing storage. If a device can store only text, study remains offline; missing audio is a nonblocking feature limitation.
5. Never delete unsynced progress to free asset space. If durable progress cannot be written, surface a clear error rather than falsely confirming a saved review. A user can manually remove optional downloads without deleting progress or the application shell.

### 10.2 Reachability-based mark-and-sweep

TTL forever means no age expiry, not infinite retention of obsolete objects. The release manifest provides the graph for garbage collection. There is exactly one logical immutable object pool, not one complete cache per release.

Protected roots:

- Current active release and its complete immutable dependency/content graph, including previously cached optional assets still referenced by this release.
- Previous healthy rollback release and its graph (retain one by default). Preserve mandatory objects unconditionally within Fluent's control; optional audio is eligible for explicit storage pressure policy. A rollback release that was not fully audio-downloaded remains a valid textual rollback.
- Every live page's pinned release, including an old tab still playing audio; prevent cleanup before its version is retired.
- Valid staged candidate, current download targets, outstanding object writes and in-flight consumers; protect partial work that can be reused.
- Installation manifest and any explicit persistent system resources not already covered by a release root.

```text
collectGarbage():
    acquire recoverable exclusive mutation/GC lease
    roots = active + previousHealthy + liveClientReleases + validStages + inflight
    if any root inventory missing or ownership uncertain:
        stop sweeping; repair metadata first
    reachable = transitiveClosure(roots)
    for cachedKey in managedCacheKeys in small batches:
        if cachedKey not in reachable and not currently leased:
            recheck root generation and ownership; delete if still unreachable
    release lease
```

Synchronize release commit, new cache writes and GC. Use short transactional coordination records plus recoverable leases/fencing, not a global lock held during long network fetches. Revalidate root generation before each destructive batch. Query service-worker clients and use persisted client-release mappings; mobile suspension can delay heartbeats, so timeout alone is not proof a page is closed. Conservatively retain old versions while ownership is uncertain, including startup navigation until its client pin is registered. Test concurrent windows and interrupted leases. The collector may delay reclaiming bytes; it must never trade correctness for aggressive cleanup.

Run GC after a new release reaches healthy state, after old clients retire, in bounded idle batches, and when storage pressure is detected. Do not scan or delete large inventories on every swipe, or block normal startup with full verification. Reconcile journals and cache contents lazily, prioritizing mandatory startup dependencies. If a protected asset disappears, repair it from the immutable origin when online; do not claim offline readiness while missing. No deletion based solely on age for reachable assets. Do not attempt to manage ordinary browser HTTP cache directly.

### 10.3 Practical cleanup algorithm and storage examples

Let `R` be the union of hashes reachable from the active manifest, previous healthy manifest, live client pins, valid candidate manifests and explicit write/consumer leases. Let `C` be the keys in Fluent's managed immutable object cache. Ordinary cleanup may remove `C − R`, and only after confirming that no root changed since the reachability calculation. Optional audio within `R` is deliberately kept in normal operation; pressure-driven audio reclamation is a different operation and must update readiness. Protect the HTML snapshot records as well as the immutable pool: prune obsolete snapshots and release metadata only after their roots retire. Never sweep another application's caches or user database.

Illustrative example (all numbers are hypothetical): a 280 MB installation has 265 MB of shared content, 15 MB of old required code/text, and a new release introduces 2 MB of changed objects. The peak managed resource footprint is roughly 282 MB plus metadata and headroom, not 560 MB. Old unique dependencies remain while they are needed for rollback; after a subsequent successful release retires that rollback root, the newly unreachable bytes can be removed. If an old tab still uses the previous release, delay cleanup rather than breaking that tab. A 500 MB budget is a target for normal offline content, not a hard promise of physical space or a reason to delete protected code or user data to meet an arbitrary cap.

To prevent race conditions, a writer must register its asset/candidate protection before network work, persist validated bytes before marking success, and release protection only when the asset is reachable or no longer needed. A collector must coordinate with the same durable root generation and short mutation lease. After a crash, inspect in-flight state and actual cache presence. Abandoned candidate protection must eventually be released under a bounded, explicit staging-retention policy (proposed: one newest compatible candidate; abandon superseded candidates after safe ownership reconciliation). This is a reachability policy, not an immutable-object TTL. When uncertainty remains, prefer keeping extra bytes over deleting a potentially live dependency.

**Why not LRU for everything?** Recently unused code, a localized text shard, or an audio object may still be needed by the current app or rollback. Age alone is not a safe deletion criterion. LRU/least-relevant eviction is appropriate only for optional media during intentional storage-pressure handling; never apply an expiration plugin to the required release graph.

## 11. Recovery, authentication, privacy and synchronization

### 11.1 Remote recovery

A stable `/sw.js` is a deliberately narrow escape hatch. Serve from a route independent of the active local HTML and of any immutable cache strategy. A fixed URL with a browser-visible changed script enables the browser to discover a critical caching-engine fix even if the installed HTML is stale. Request normal `registration.update()` opportunistically after launch/reconnect, not before rendering. Ensure every engine version can understand at least its supported predecessor metadata; unsupported versions enter controlled recovery rather than clearing everything.

Define a separately tested operator recovery path: publish repaired worker, preserve user IndexedDB and outbox, validate or rebuild only release metadata/asset caches, recover from previous healthy snapshot or download the current public release, then activate safely. Never unconditionally call `caches.delete()` across the origin or wipe all IndexedDB. If feasible, keep a separate out-of-scope recovery/help origin that cannot be intercepted by the damaged learner worker; it can provide instructions but cannot directly manipulate another origin's storage. No remote mechanism can guarantee recovery if the browser never runs its update process, is offline, or has removed all data. Provide documented manual recovery as a last resort, explicitly distinguishing repair from destructive reset.

### 11.2 Progress and account state

The SRS engine runs locally. Commit every rating, hide/restore operation and associated study event to account-scoped IndexedDB before treating it as durable, using a transaction for local state plus outbox. Use unique operation IDs and idempotent D1 sync. Define conflict resolution and ordering for multiple devices; preserve review history rather than blindly overwrite it. Do not implement a full sync protocol inside the cache engine; the data layer owns it, with documented compatibility tests. Sync on foreground, reconnect and periodic opportunities; network failure never blocks a cached card. Avoid collecting sensitive content in telemetry.

An already authenticated local account may continue studying offline after server session expiry, subject to explicit sign-out/account isolation. Reauthenticate for server operations when connected. Do not cache login OTPs, bearer tokens, authenticated API bodies or account-specific HTML in the public asset cache. Use secure session mechanisms and account-scoped data access; on sign-out stop account-specific work and enforce a documented local data removal/retention policy. Offline data is not a proof of current server authorization; admin access and privileged actions require online authorization. Do not store company/customer confidential information in public immutable assets. Browser storage is not an encrypted vault or a backup.

### 11.3 Observable failure states

- **Ready offline:** verified mandatory app/text resources and service-worker control.
- **All content downloaded:** additionally all selected optional audio/resources verified.
- **Partial content:** cached text and audio subset available; no interruption to study.
- **Setup incomplete / repair needed:** no valid local mandatory set; continue online when possible, otherwise show honest recovery guidance.
- **Update pending:** old healthy release still works; show a status only if helpful, never interrupt study with routine update notifications.
- **Storage or network restriction:** explain what functionality is affected, allow resume or storage management; avoid repetitive warnings.

## 12. Performance and measurement

Proposed acceptance budgets for representative flagship phones up to four years old and a mid-range comparison device. Measure release builds with realistic content, not developer instrumentation alone. Report p50/p95, OS/browser, hardware, cache state and network conditions.

| Metric | Target |
|---|---|
| Warm resume to usable study UI | p95 ≤ 100 ms (application-controlled time; OS launch overhead reported separately) |
| Cached cold startup to first interactive card | p95 ≤ 500 ms after navigation/JS timing start; measure end-to-end icon-tap separately |
| Cached next-card readiness | p95 ≤ 50 ms; animation should not wait for optional audio |
| Animation pacing | Stable 60 FPS at 60 Hz; target native refresh rates up to 120 FPS where browser/device permit; no promise of >60 on 60 Hz or restricted browsers |
| Network requests awaited on cached startup | 0 |
| Re-download of an intact, verified unchanged immutable object | 0 during ordinary operation |
| Offline minimum readiness | All mandatory resources verified; no dependence on server for textual study |

Use transform/opacity animations, precompute lightweight card state, defer heavy work, avoid layout thrashing and large main-thread tasks; honor reduced motion. First setup over a network has separate metrics (first useful render, time to offline readiness, bytes); don't conflate with cached startup. No full-cache hashing, cache enumeration, remote session check or bulk download before the first interactive card. Verify integrity on ingestion; reconcile presence and readiness on demand and in bounded background work rather than rehash every object on every launch. Track memory, long tasks, dropped frames, network transfer and battery-sensitive behavior.

## 13. Implementation modules and interfaces

Prefer a small number of modules with clear ownership. Do not duplicate download or cache logic in UI components, the service worker and admin.

| Module | Responsibilities |
|---|---|
| Build/release publisher | Deterministic build, hash inventory, upload, HTML publish, purge, verify, rollback |
| Worker routing | Committed HTML navigation, immutable cache-first responses, bypass API/recovery paths, lifecycle |
| Release manager | Discovery, candidate validation, staged download, atomic metadata promotion, health/rollback |
| Asset store | Verified read/write, integrity metadata, canonical key, range support |
| Download coordinator | Priority, concurrency, deduplication, network permissions, retry/resume |
| GC/storage manager | Protected roots, leases, storage estimates, pressure policy, cleanup |
| SRS adapter | Read-only next-two preview and local data contracts |
| Sync data layer | Account state, outbox, idempotency, compatibility |
| Settings UI | Download mode, Wi-Fi policy, offline status, pause/resume, optional content management |

Suggested interfaces (illustrative TypeScript, not a mandate to use a particular framework):

```ts
interface AssetRef { url: string; sha256: string; bytes: number; required: boolean }
interface AssetStore {
  hasVerified(ref: AssetRef): Promise<boolean>;
  get(ref: AssetRef): Promise<Response | undefined>;
  putVerified(ref: AssetRef, response: Response): Promise<void>;
}
interface DownloadCoordinator {
  request(ref: AssetRef, priority: 0 | 1 | 2 | 3 | 4): Promise<void>;
  setMode(mode: 'smart' | 'all'): void;
  setBulkPolicy(policy: 'wifi-only' | 'any-network'): void;
  pauseBulk(): void;
  resumeBulk(): void;
}
interface ReleaseManager {
  discover(): Promise<void>;
  stage(candidate: string): Promise<void>;
  activateAtSafeBoundary(): Promise<void>;
  acknowledgeHealthy(releaseId: string): Promise<void>;
  recover(): Promise<void>;
}
```

Implement service-worker messages as versioned, validated commands. Do not expose arbitrary URL caching or privileged GC actions to untrusted inputs. Use origin checks and allowlisted inventory resources. Avoid premature optimization; verify the vertical slice on devices before adding more layers.

## 14. Required acceptance and fault-injection tests

Automate with browser integration tests where possible and supplement with physical iOS/Android installed-PWA tests. A desktop emulation alone is insufficient. Test current supported OS releases and explicitly selected oldest supported OS version (proposed iOS 17+ baseline; Android Chrome minimum to be defined by feature/device verification). Use Safari browser and installed iOS PWA, Android Chrome browser and installed PWA. Verify installation-context storage behavior independently; do not assume sharing between browser and installed app.

| ID | Scenario | Pass criteria |
|---|---|---|
| A01 | First online setup, then airplane mode | Entire textual catalog, local SRS, settings and progress work after close/reopen |
| A02 | Cached startup with 30s network delay / DNS failure | Interactive card appears without awaiting network |
| A03 | New HTML; terminate before changed JS is downloaded | Previous healthy release starts offline |
| A04 | Kill process during cache write / before commit / after commit | Coherent old or new release; recovery without losing progress |
| A05 | Missing / invalid hash / wrong MIME / 404 dependency | Reject candidate, preserve active release; no poisoned object stored |
| A06 | Change one JS chunk; identical text/audio | Transfer only new HTML, manifest and genuinely missing assets |
| A07 | Change one pronunciation or text shard | Unchanged objects reused; no full-library re-download |
| A08 | Purge HTML tag on actual Cloudflare deployment | New HTML becomes discoverable; immutable assets remain valid; verify old release paths |
| A09 | Failed purge / stale edge HTML | Deployment reports failure and retries; client remains usable and rejects lower publication generation |
| A10 | Server rollback | Old immutable assets remain available; newer publication generation accepted |
| A11 | New release boots unsuccessfully | Bounded rollback/quarantine; no reload loop; data preserved |
| A12 | Update during live gesture/audio/study | No interruption; old page remains pinned; next safe startup activates |
| A13 | Multiple clients with different releases and concurrent GC | No live dependency deleted; orphan objects eventually removed |
| A14 | Repeat 100 small releases | Local storage converges to reachable assets, rollback and bounded staging; no version-cache duplication |
| A15 | Next-two SRS prefetch, rating changes queue | Correct two upcoming cards prioritized; no duplicate live fetch; previous assets retained |
| A16 | Slow network, fast swipes, optional audio absent | Study never blocks; audio fails gracefully; current work prioritized |
| A17 | Full download pause, kill, resume | Verified completed assets reused; progress accurate |
| A18 | Wi-Fi/cellular/unknown transport | Default policy respected where detectable; unknown requires explicit authorization; no silent bulk transfer |
| A19 | Low quota mid-update/bulk, persistence denied | Old release stays usable; GC safe; accurate degraded status |
| A20 | Missing cached resource, browser evicts origin | Repair online if possible; honest offline failure if no local resources remain |
| A21 | Offline reviews, expired session, reconnect | Durable local outbox syncs idempotently; no lost or duplicated events |
| A22 | Worker caching bug fixed at stable URL | Browser discovers worker update; repair without clearing personal data |
| A23 | App locks or OS suspends background work | Resume correctly on foreground; never falsely claim bulk completion |
| A24 | Full offline audio and range playback | Selected US/UK variants playable offline on actual iOS/Android |
| A25 | Account changes and admin origin | No leaked account state, no cached auth API responses or learner worker controlling admin |
| A26 | Installed PWA after updated manifest | Same app identity/start URL; no duplicate app or lost local data |
| A27 | Device benchmark, 60/120 Hz and reduced motion | Meet agreed performance budgets or record measured exceptions and remediation |
| A28 | Backend or local schema compatibility failure | Candidate blocked or safe fallback; no destructive rollback of user data |

Release gate: A01–A28 must be automated or documented with reproducible physical-device evidence. Report failed tests, browser limitations and observed timings; do not assert production readiness solely from a code review. Test using actual CDN headers, purge behavior and worker scope, not mocked infrastructure alone.

## 15. Delivery sequence

1. Vertical slice: stable worker, deterministic hashes, mandatory text, cache-first startup, offline progress and physical-device airplane-mode test.
2. Automated publisher, release inventory, staging/promotion, health acknowledgement, rollback and real CDN tag purge.
3. Shared coordinator, two-card lookahead, full download, Wi-Fi/unknown transport settings and pause/resume.
4. Reachability GC, quota-pressure behavior, recovery drills, security/isolation and compatibility tests.
5. Performance tuning on representative phones, fault-injection suite and production release gate.

The order above is a suggested engineering sequence, not a change to the required final features. Each slice must preserve the currently working offline experience.

## 16. Primary technical references

Baseline reviewed 2026-12-11; key Cloudflare, browser storage, media range and service-worker references rechecked 2026-12-12. These describe platform behavior, not evidence that Fluent already implements or passes the contracts above.

- Cloudflare: [Purge cache by Cache-Tags](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-tags/)
- Cloudflare: [Edge and Browser Cache TTL](https://developers.cloudflare.com/cache/how-to/edge-browser-cache-ttl/), [CDN-Cache-Control](https://developers.cloudflare.com/cache/concepts/cdn-cache-control/), [Cache Rules settings](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/)
- Cloudflare: [Workers cache purge semantics](https://developers.cloudflare.com/workers/cache/purge/), [How the Cache works](https://developers.cloudflare.com/workers/reference/how-the-cache-works/), [Workers static asset version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)
- MDN: [Using Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers), [Cache](https://developer.mozilla.org/en-US/docs/Web/API/Cache), [updateViaCache](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/updateViaCache)
- MDN: [Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [Network Information API](https://developer.mozilla.org/en-US/docs/Web/API/Network_Information_API)
- WebKit: [Updates to Storage Policy](https://webkit.org/blog/14403/updates-to-storage-policy/)
- MDN: [Web App Manifest id](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/id), [start_url](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/start_url)

- MDN: [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching), [Request cache mode](https://developer.mozilla.org/en-US/docs/Web/API/Request/cache), [Cache.put](https://developer.mozilla.org/en-US/docs/Web/API/Cache/put)
- Cloudflare: [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/), [Enable R2 CDN caching](https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2/), [Purge API](https://developers.cloudflare.com/api/cache/methods/purge/)
- Chrome for Developers: [Serving cached audio and video](https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video), [Range requests](https://developer.chrome.com/docs/workbox/modules/workbox-range-requests)

## Appendix A. Failure scenarios and expected behavior

| Fault | Correct response | Why |
|---|---|---|
| No connection at normal launch | Immediately serve last committed HTML and local study data | A network timeout is not a startup strategy. |
| New HTML appears before phone has downloaded new JS | Keep old active snapshot; stage new candidate | A new pointer without its dependencies is not a release. |
| Process dies after cache write but before metadata write | Reconcile and revalidate existing bytes | A cache miss in metadata is not necessarily a network miss. |
| Process dies immediately after active pointer commit | Boot new candidate if coherent; otherwise recover compatible previous healthy release | Commit visibility and health acknowledgment are different. |
| HTML purge fails after origin publish | Retry targeted purge; verify generation; do not declare success | Old clients stay usable, but operator needs truthful deployment status. |
| Old edge response arrives after new publication | Reject stale generation; retry discovery normally | Never silently downgrade because of stale infrastructure. |
| CDN returns login HTML for a script or clip | Reject unexpected content type/digest; keep prior release | A `200` status alone does not make a valid asset. |
| OS suspends app during bulk download | Resume missing objects on next foreground opportunity | A PWA cannot demand continuous OS background execution. |
| User moves from Wi-Fi to mobile network | Pause bulk if detectable and required by settings; unknown transport follows explicit permission policy | Avoid surprise large mobile transfers. |
| Browser deletes cache while IndexedDB survives | Reconcile metadata, repair required assets online or use compatible intact fallback | Readiness must reflect actual bytes. |
| Entire origin is evicted | Online reinstall/restore synced data; offline recovery unavailable | No service worker or local state remains to execute. |
| Previous release still open in another window | Retain its complete protected dependency graph | GC must not break a live client. |
| Storage too low to stage update | Reclaim unreachable objects and defer if still insufficient | A working release is more valuable than a newer incomplete one. |
| Storage too low to save a review | Report failure, retain unsaved UI state where possible, allow retry | Never falsely confirm a durable action. |
| Broken worker routing or update loop | Publish compatible stable-URL worker fix; repair managed caches only | Recovery must not depend on the broken HTML executing. |
| Full audio downloaded and new release changes one clip | Preserve all shared objects; download just new clip under bulk permission; report updated coverage | Full availability is scoped to the current inventory. |

## Appendix B. Implementation handoff and operational checklist

### B.1 Deliverables the coding agent must provide

- Repository inventory identifying actual framework, bundler, Cloudflare routes, asset hosting, service worker, SRS interfaces, IndexedDB and sync schema. Do not invent file names or claim an existing implementation without inspecting it.
- Reproducible production build with content hashes and automatically generated dependency manifest; CI validation of closure, byte identity and compatibility.
- Explicit CDN rules/headers and deployment scripts; publish and rollback runbooks with actual environment configuration and least-privilege secrets.
- Worker routing implementation, local metadata schema, asset store, staging and activation state machine, shared scheduler, storage-pressure handling and GC.
- User-facing offline settings and truthful readiness state. Preserve the existing approved mobile UI direction; this specification does not request an admin or learner redesign.
- Automated tests, physical-device test instructions and evidence, release transfer report, startup timing report and fault-injection results. A passing desktop test or mock network alone is not production evidence.

### B.2 Deployment preflight and recovery checklist

Before publishing: confirm deterministic output; compare manifest hashes; check new and prior objects directly at the origin; verify compatible schema/backend; acquire publication lock; publish canonical HTML; purge the HTML tag; check current generation through CDN; run a cached install/update smoke test. Record failure if any step fails. Retry idempotently from the last confirmed stage rather than purging everything.

During an incident: identify whether the fault is CDN visibility, missing immutable origin object, release incompatibility, service-worker routing, browser eviction, or account data. For release defects republish a compatible known-good HTML at a greater generation and purge. For a caching-engine defect deploy the stable worker repair path. For missing immutable origin objects restore the exact expected bytes; never put different bytes under the old hash. For evicted local storage rebuild while online and restore previously synced account data. Never use a destructive clear-all command as an automatic recovery strategy. Collect minimal diagnostics and preserve unsynced data.

### B.3 Decisions and verification still required before production

No additional product input is needed to start implementation using the defaults in this document. The following are not yet established facts: actual repository structure; selected Cloudflare plan, route and cache mechanism; measured text/audio footprint; oldest supported iOS/Android versions; performance on physical phones; and actual availability of persistence or reliable network-type signals. Implement against feature detection and record verified results. The all-text-offline policy, stable worker exception, one-release rollback, indefinite initial server retention, safe-startup activation and offline session behavior are recommended defaults adopted for implementation, not individually confirmed owner choices. Do not relax explicit requirements (two-card lookahead, Wi-Fi-only default for bulk, immutable assets, HTML-led release, atomic activation and mobile-only learner) without approval.

## Final contract

**Publish immutable objects first; publish HTML last; purge the HTML tag. On the phone, serve the last committed HTML immediately; discover updates in the background; download only missing objects; commit new HTML only when its mandatory dependencies are ready. Prefetch the next two SRS cards, retain useful content, and collect only unreachable objects. Never sacrifice a working offline installation or unsynced progress to perform an update.**
