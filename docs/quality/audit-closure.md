# Engineering audit closure register

13 December 2026. Baseline 66ccbe9bb97682168e668499373e9bb2f20fb026. This register indexes the prior
Fluent engineering constitution/deep audit and ultra-performance investigation, Reddit native-feel discussion,
Safari frame-rate research and Cloudflare review. IDs are retained from the original audit. This is a
coverage ledger, not a claim that the audit, tests, fixes or device measurements are complete.

## How to close an item

Use the latest trunk and open PRs, read actual code and cite commit-specific paths/lines. Check the original
audit specifications if supplied by the owner; they contain detailed hypotheses and acceptance contracts.
For each ID record disposition, reproduction, exact versions, security/correctness/accessibility/maintenance
checks, regression test, before/after evidence, PR/commit, owner, and residual risk. Use: verified implemented,
needs fix, research pending, deferred with reason, rejected with evidence, or not applicable with evidence.
A draft is not verified. A hypothesis is not a vulnerability or an observed performance bottleneck.
Never trade a higher engineering priority for a lower one. Work on small branches; do not deploy, purchase
a plan, change credentials or repository protection without explicit permission.

## Existing draft coverage

| PR | Scope | Audit IDs |
| --- | --- | --- |
| [48](https://github.com/jfbaro/fluent/pull/48) | Canonical priorities, rules 45–54, dated browser register, protocol, JSON frame evidence | M05/M08/M10, P25 partial |
| [49](https://github.com/jfbaro/fluent/pull/49) | Indexed review-day query | P04 |
| [50](https://github.com/jfbaro/fluent/pull/50) | One read-only startup snapshot | P01 partial |
| [51](https://github.com/jfbaro/fluent/pull/51) | Edge geometry outside frame paint | P12, C09 partial |
| [52](https://github.com/jfbaro/fluent/pull/52) | Localise active label opacity | P11 |
| [53](https://github.com/jfbaro/fluent/pull/53) | One R2 read for ordinary GET | P28 partial |
| [54](https://github.com/jfbaro/fluent/pull/54) | Bounded actual-byte JSON reader | S01 partial (other raw bodies remain) |
| [55](https://github.com/jfbaro/fluent/pull/55) | Shared edge-cache allowlist and dated CF-01–10 staging plan | S04/S10/P28–32/M09 partial |
| [56](https://github.com/jfbaro/fluent/pull/56) | Continuous swipe benchmark correction | M08/P25 partial |

All above are draft, unmerged and untested by the author at creation. Check current status and any newer PRs;
#45 was open at audit time. Rebase/review each on current main. Combine #48 and #56 evidence changes
without dropping either. Link the Cloudflare register from the canonical platform register after both land.
Check ADR numbering at merge time. No release approval is implied.

## Security and privacy: first gate

| ID | Required follow-up |
| --- | --- |
| S01 | Validate #54 on workerd, actual UTF-8 caps, cancellation, malformed/missing bodies, all callers; separately bound raw publication PUT and webhook bodies. |
| S02 | Reproduce concurrent R2 immutable uploads; verify conditional create semantics, digest/key binding, idempotent same-byte upload and conflict on different bytes. Preserve key formats and hash integrity. |
| S03 | Reproduce account blocking vs OTP/Google openSession race with controlled barriers; atomic permitted status transitions and session insertion; blocked accounts cannot reactivate on concurrent sign-in. |
| S04 | Route-level auth and quota abuse: gated downloads, invalid paths, revoked/blocked users, rate limits, Workers Cache bypass and denial-of-wallet. Never expose gated assets for speed. |
| S05 | Account enumeration: compare status, shape and timing under unknown/blocked users, Turnstile outage, mail failures and rate limits; preserve anti-abuse policy. |
| S06 | Turnstile hostname/action, replay, production/test key setup, fail behavior and staging separation. |
| S07 | OIDC direct trusted TLS token-response exception, Google guidance, issuer/audience/expiry/nonce/PKCE/state/handoff, identity linking, admin privilege and timeouts. Do not claim missing local JWT verification alone proves a flaw. |
| S08 | Offline logout, local lock vs server revocation, account switch, concurrent tabs, admin same origin, stale background work and cached content. |
| S09 | Opt-in telemetry error privacy: canaries for secrets, email, notes, card IDs, URL query and paths. Allowlist stable codes; no private text upload. |
| S10 | Security header/CSP parity across fresh, cached, static, 200/206/304/error and redirect paths; review #55. Avoid blind COEP/COOP changes. |
| S11 | Verify actual protected trunk, required checks, release gates, least token scope, action pinning, dependency/secret scanning. Owner controls repository settings. |
| S12 | Privileged role/status/publication mutations and audit atomicity, last admin, break-glass, webhook replay and submission authorisation. |

## Correctness, offline and lifecycle

| ID | Required follow-up |
| --- | --- |
| C01 | SW job promise settlement on cache/DB failure, digest mismatch dedup, slot release and queue progress. |
| C02 | Release pin transaction completion vs boot ack, worker termination, rollback and live clients. |
| C03 | Interleave stage/discover/promote/rollback/GC; protect live and candidate roots, use consistent metadata mutation. |
| C04 | Extendable-event lifetime for durable message work, interrupted bulk/setup and restoration; no reliance on untracked timers. |
| C05 | First uncontrolled page and controlled release integrity, unknown paths, corruption and fallback. |
| C06 | Inject failures after committed rating; never report a durable rating as failed or permit duplicate retry. |
| C07 | Strict IDB durability, quota, killed process, versionchange, backup/restore and recovery; do not weaken durability for latency. |
| C08 | Account/session generation and cancellation across boot, sign-out, switches, late async results and tabs. |
| C09 | Async edge-back underlay lifecycle, release/cancel/blur/resize, stale reveal; #51 only removes per-frame read. |
| C10 | Reentrant swipes, pointer loss, multi-touch, scroll, rapid Undo/Hide, animation rejection and destroy; no duplicate rating. |
| C11 | Differential scheduling tests: day boundaries, DST, timezone, FSRS fuzz, plan/early review, repeated ratings, personal cards. |
| C12 | End-to-end publication/rollback, verified immutable objects, old clients, schema/protocol compatibility, partial updates, corrupted cache, recovery. |

## UX/accessibility

| ID | Required follow-up |
| --- | --- |
| U01 | Mockups and all four languages, Day/Night, 320pt, 130% text and long expressions. |
| U02 | Gesture semantics and equivalent keyboard/buttons, actual-release commit and Undo. |
| U03 | Cancellation, interruption, velocity continuity, return and navigation; no accidental double actions. |
| U04 | WCAG 2.2 AA, Reduce Motion, focus, inert/pre-rendered copies, no duplicated IDs, real VoiceOver/TalkBack. |
| U05 | Listen first sound, pause/next/replay/seek, speed, interruptions, lock screen, offline and sound quality. |
| U06 | First usable card and honest setup state, no artificial splash, stale content, theme flash or wrong account. |
| U07 | Admin UI consistency, safe destructive actions, performance at documented scale trigger. |
| U08 (added) | Reddit native-feel tips: current overscroll, tap highlighting, button/card selection and callout are present. Preserve native elasticity where feasible, intentional press feedback, text copying, editing, accessibility zoom and user-controlled refresh/recovery. Selective context-menu suppression only if demonstrably needed. Reject blanket suppression, disabled zoom and artificial delays. |

## Maintainability, code quality and documentation

| ID | Required follow-up |
| --- | --- |
| M01 | Semantic duplication and naming review; canonical shared code/tokens; no speculative abstractions. |
| M02 | Map responsibilities of large SW/Listen/Study modules; extract only coherent independently tested pieces, not arbitrary line-count targets. |
| M03 | Explicit ownership/lifetime for singleton account, study, settings, usage and SW metadata. |
| M04 | Unsafe casts, swallowed errors, resource cleanup, unawaited promises, shared validation and typed contracts. |
| M05 | Review #48 for canonical priority order; update this review prompt and relevant agent rules without duplicating policy. |
| M06 | PRD/ADR consistency, superseding old decisions, actual gesture/audio/offline/privacy/cost/budget contracts, traceability to tests. |
| M07 | Update enduring diagrams as code changes: trust boundary, boot dependencies, rating transaction, SW state/rollback/GC, audio lifecycle, deployment. |
| M08 | Quality tests and actual enforced branch checks; launch module graph, bundle budgets, stable structural gates before noisy timing gates; #48/#56. |
| M09 | Paid tier/custom domain only with new approved ADR and safe origin migration; no surprise costs. |
| M10 | Small reversible PRs, tests-first bug fixes, actual baseline/candidate evidence, explicit rejection of complexity. |

## Performance: all 33 original investigation IDs

| ID | Candidate and next decision |
| --- | --- |
| P01 | #50 partial; instrument full boot graph, overlap only independent work, account-safe loading and in-flight dedup. |
| P02 | AOT typesetting, search keys, sorting, formatting, highlight segments; compare bytes, parse, memory, four languages, stable hashes. |
| P03 | Eager screen/module/CSS/vendor graph; split by actual journey while precaching every required offline chunk; stable hashes and bytecode cache. |
| P04 | #49 indexed day; compare 0/1k/36.5k/100k reviews, equivalent ordering and memory. |
| P05 | Profile/report full-log aggregation and retrievability loops; incremental summary only with Undo/import consistency. |
| P06 | Avoid unchanged plan writes and repeated plan traversal; prove no-op semantics, preserve durability. |
| P07 | Account/release/schema/revision-bound startup checkpoint; no premature private content, validate before rating, full fallback. |
| P08 | Existing virtual library; search/filter invalidation and large catalog, benchmark before additional content-visibility/virtualisation. |
| P09 | Startup module side effects, font/CSS/theme flash and main-thread background tasks. |
| P10 | Speculative next-card data/layout/audio for possible outcomes; authoritative FSRS/IDB, cancellation, input locks, interrupted transitions, Undo. |
| P11 | #52 direct label opacity; style/repaint traces and visual equivalence. |
| P12 | #51 geometry caching; viewport/resize and physical installed iOS tests. |
| P13 | Deep DOM card cloning/scroll restoration; compare reusable faces or minimal snapshots, accessibility and memory. |
| P14 | Velocity-continuous handoff, spring keyframes or fitted easing; WebKit linear() compositor issue, no change to commit thresholds. |
| P15 | Coalesced/predicted pointer events, bounded sample history/GC; visual-only prediction; actual input authoritative. |
| P16 | GPU raster/layer/mask/shadow/containment and promotion; avoid excessive will-change and retain visuals. |
| P17 | Existing navigation transition vs View Transition API and native scrolling, focus/interactive back/reduced motion. |
| P18 | CSS Typed OM, pointerrawupdate, native frame-rate controls, 120Hz, OffscreenCanvas/WebGL only isolated experiments; no artificial refresh boosting or busy polling in production. |
| P19 | Cooperative priority scheduling, cancellation, bounded work slices, real idle vs timer, Web Workers only for proven costs. |
| P20 | SW queue retry backoff holding slots, adaptive concurrency and priority inversion; preserve R54 and lifetime. |
| P21 | Listen decoded cache, PCM memory and assembly, worker transfers/AOT metadata, preserve one-recording lock-screen behavior. |
| P22 | Duplicate audio hashing/copy; maintain integrity contract across controlled/uncontrolled clients and corruption. |
| P23 | SW cached audio ranges, Blob vs ArrayBuffer, exact 206/416 and memory. |
| P24 | OPFS, compact indexes, typed arrays, WASM/SIMD, SQLite, AudioWorklet/WebCodecs only if measured large workload warrants complexity. |
| P25 | #48/#56 evidence and methodology; actual present/touch latency vs rAF, scoped LoAF and low-overhead private telemetry. |
| P26 | SW healthy-navigation fast path, cache handles and validated metadata, invalidation and pin/ack/rollback safety. |
| P27 | Verified downloads, hash buffers, batched bookkeeping, partial recovery and release staging. |
| P28 | #53/#55 partial; R2/D1 operations, selective public static asset routing and edge cache, no auth bypass. |
| P29 | Mutable HTML generation/ETag, 304, origin-dependent HTML, safe edge tag purge; no extra mutable pointer or arbitrary 12h TTL. |
| P30 | HTTP/3/QUIC/TLS, connection reuse, H2 vs H3 packet loss, compression, Early Hints, priority and 0-RTT replay safety; CF register. |
| P31 | Dictionary transport and immutable delta size; CDN/client compatibility and cache variant integrity. |
| P32 | Navigation preload/speculative prefetch only on network-needed paths; no wasted healthy offline requests. |
| P33 | Admin usage aggregation, indexes/pagination and documented scale trigger; privacy, bounded cost. |

Additional research from the earlier performance investigation: benchmark Svelte + existing TypeScript/WAAPI
against Motion/GSAP/SolidJS or vanilla TS only if a bottleneck justifies it. Prefer no migration or dependency
without a material full-journey benefit. Compare native asynchronous scrolling/scroll snap/scroll timelines
against the existing swipe engine, including all directions and nested scrolling. Investigate browser
scheduler limits and 60/90/120Hz on physical phones, never claim rAF is displayed FPS. Keep security and
accessibility intact; browser-specific paths require dated evidence and a removal plan.

## Independent review and merge order

Review #48 and #56 methodology before trusting performance numbers; reproduce S01–S12 and C01–C12 first
where they touch candidate code. Review #54 early. Then independently review #49/#50, #51/#52, #53, #55;
resolve file conflicts and overlap with other contributors. #55 is preparation only; activation needs
authorised staging evidence, not a merge-side effect. Use the repository's actual check/release policy.
Mark ready only after tests and evidence; merge small green PRs sequentially to main with owner-authorised
merge workflow. Rebase and rerun on latest commit; do not bypass required checks or deploy.
Reject or close PRs whose benefit is absent or complexity is unjustified. Create further focused PRs for
reproduced findings, not one speculative rewrite. Keep this ledger updated through each change.

## Source seeds

- https://rida.dev/blog/bypassing-ios-safari-60-fps-limit (experimental technique, verify current WebKit)
- https://react-aria.adobe.com/blog/sheet (native scrolling/timelines)
- https://webkit.github.io/explainers/animation-frame-rate/
- https://bugs.webkit.org/show_bug.cgi?id=294338
- https://bugs.webkit.org/show_bug.cgi?id=281429
- https://www.reddit.com/r/PWA/comments/1qjgc6g/small_things_that_will_reduce_browser_feel_inside/
- https://www.w3.org/TR/pointerevents3/
- https://w3c.github.io/IndexedDB/
- https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing
- https://web.dev/articles/at-property-performance
- https://developer.mozilla.org/en-US/docs/Web/API/Prioritized_Task_Scheduling_API
- https://developer.mozilla.org/en-US/docs/Web/API/Long_Animation_Frames_API
- https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
- https://developers.cloudflare.com/workers/cache/
- https://developers.cloudflare.com/workers/cache/cache-keys/
- https://developers.cloudflare.com/workers/cache/purge/
- https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
- https://owasp.org/www-project-application-security-verification-standard/
- https://openid.net/specs/openid-connect-core-1_0.html

Verify sources and support at the actual release date. These are research leads, not blanket endorsements.
