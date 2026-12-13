# Edge performance and cache safety

Added 13 December 2026. Research and staging plan; production Workers Cache is NOT enabled by this change.
Baseline 66ccbe9bb97682168e668499373e9bb2f20fb026. Revalidate these findings on each Fluent release and relevant
Cloudflare, Wrangler, browser or OS update. Follow the engineering priority order in commandments (PR #48).

## Current architecture and opportunity

Fluent runs on workers.dev, not Pages. The global CDN is available on the Free zone plan; Workers already run
on the global edge. Neither fact proves a given R2 response is served from a shared cache. New Workers Cache
is a distinct zoneless cache in front of the Worker, including workers.dev. Its hits bypass Worker code,
tiering and request collapsing are provided, and its own tag purge is independent of zone cache or local SW
storage. It counts all requests at ordinary Workers rates including normally free static asset requests.
The default key excludes host, Cookie and Authorization; never use it to cache protected content.

Checked-in worker/wrangler.jsonc and tools/release/setup-cloudflare.mjs use run_worker_first: true and do not
enable Workers Cache. The actual generated production/staging configuration is ignored by git and not audited.
Do not rerun setup simply to change caching: it provisions and deploys resources. Respect ADRs 0019, 0026,
0039, 0043 and 0063. No paid plan, domain move or live config change without owner approval.

## Route boundary

| Route | Initial shared edge policy | Browser policy |
| --- | --- | --- |
| Public immutable /assets/ | Eligible, only successful public immutable responses | Existing immutable |
| /content/, /releases/, /audio/ | No store, always authorise | Existing private immutable and verified offline cache |
| Learner HTML, including deep links | No store at shared edge | Existing no-cache, generation ETag |
| /sw.js | No store at shared edge | Existing always revalidate |
| /admin/, /admin/assets/ | No store initially; audit separate static asset fast path | Existing policy |
| API, sign-in, publication, webhooks, private, errors | No store | Existing policy |

A small central allowlist applies Cloudflare-CDN-Cache-Control without weakening Cache-Control. Only public
learner assets get the fluent-public-immutable tag. All paths must remain Worker-first until security
headers and routing parity are demonstrated. No new mutable pointer. An immutable body may still need a
security-header update, so do not enable cross-version cache until deployment/purge/rollback tests pass.

## Staging experiment, not a production switch

1. Review the code and tests; verify current Wrangler schema and Cloudflare docs. Run the baseline on an
   approved staging Worker, with separate credentials and data. Record the actual config (redacted).
2. With explicit staging authorisation only, set cache.enabled=true in the staging Wrangler config. Leave
   cross_version_cache false. Do not enable caching in production or modify the account plan.
3. Test first and repeat GET, HEAD, conditional, query, malformed, range, signed-out, signed-in, blocked,
   revoked and two-account requests across PoPs and hostnames. Protected routes must never serve shared HIT.
   Check real header precedence, security headers, CDN status and origin invocation counts. Test a Worker
   version update, release publication and rollback with old tabs and pinned offline clients.
4. Compare TTFB p50/p95, transfer sizes, R2 reads, D1 reads, Worker requests/CPU and cache hit ratio. Compare
   eligible public assets versus existing static assets, including cost and Free daily quota. Verify content
   hashes and compressed/uncompressed byte equivalence. Disable and purge staging cache on failure.
5. Only after evidence and review consider cross_version_cache=true. Specify version-tag purge and emergency
   rollback/disable procedure, including stale security headers. Never rely on purge as authorisation.
6. Mutable HTML tag caching is a separate experiment: origin-dependent link preview HTML, generation and
   publication races, purge failures, rollback, freshness, rate-limiter bypass and multi-host behavior must be
   resolved first. Keep HTML no-store at the shared edge until then. A global tag purge does not purge browser
   or SW storage. Do not introduce arbitrary TTLs as a substitute for release correctness.

## Further investigations (dated 13 December 2026)

| ID | Hypothesis / measurement | Fallback / retire |
| --- | --- | --- |
| CF-01 | Workers Cache on public assets: verify multi-PoP HIT and operation count, Free quota and security | Existing Worker/R2 path; disable if quota, security or maintenance cost outweighs gain |
| CF-02 | Cross-version cache and tag purge: prove release/header invalidation and failure recovery | Version-isolated cache; retire if equivalent platform default or stale headers |
| CF-03 | Public static assets: selective run_worker_first, generated _headers, retention of old hashes | Current routing; never move gated assets or mutable SW outside required logic; verify Range support |
| CF-04 | HTTP/3/QUIC and TLS1.3: inspect actual nextHopProtocol, DevTools and transport traces on cold/warm installs; H2 vs H3 under loss, roaming and RTT | Browser negotiation/H2 fallback; avoid protocol-specific assumptions, domain sharding or forced upgrade |
| CF-05 | Brotli/Zstd: inspect negotiated content-encoding, compare compressed bytes and CPU, decoded SHA-256 | Existing negotiation; no custom precompression unless measured and hash/variant correctness proven |
| CF-06 | Early Hints, fetchpriority, modulepreload and same-origin connection reuse: measure first usable card | Existing HTML and offline delivery; no unneeded network on healthy SW |
| CF-07 | Smart Placement and D1 read replicas: compare global API latency, replica consistency and DB session semantics | Current placement/primary; never stale auth, block status or publication reads |
| CF-08 | Shared compression dictionary transport: verify actual CDN/client support, bytes, CPU, cache isolation | Ordinary Brotli/Zstd and immutable deltas; no dependency if benefit marginal |
| CF-09 | 0-RTT: verify availability and replay policy; leave disabled unless security review and material benefit | Normal TLS resumption; no replayable state changes |
| CF-10 | Custom domain and Workers Paid: compare Free quota, WAF/rules, usage costs and origin-scoped IndexedDB migration | Current Free architecture, no purchase; owner approval and ADR before change |

Owner: release reviewer / experiment author; all entries are proposals, no live validation yet. Append review
date, exact versions, code/ADR, measurement, tests, fallback and retain/remove decision to the platform register
(or link this dated register from it when PR #48 merges). No production enablement is included.

## Sources checked 13 December 2026

- https://www.cloudflare.com/plans/free/
- https://www.cloudflare.com/network-page/
- https://developers.cloudflare.com/workers/cache/
- https://developers.cloudflare.com/workers/cache/configuration/
- https://developers.cloudflare.com/workers/cache/cache-keys/
- https://developers.cloudflare.com/workers/cache/purge/
- https://developers.cloudflare.com/workers/cache/limitations/
- https://developers.cloudflare.com/workers/static-assets/routing/worker-script/
- https://developers.cloudflare.com/workers/static-assets/headers/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/configuration/placement/
- https://developers.cloudflare.com/speed/optimization/protocol/http3/
- https://developers.cloudflare.com/speed/optimization/content/compression/
- https://developers.cloudflare.com/speed/optimization/protocol/0-rtt-connection-resumption/

No real endpoint, Cloudflare dashboard, billing, staging or protocol measurements were inspected. Validate
all configuration and plan-sensitive claims before rollout.
