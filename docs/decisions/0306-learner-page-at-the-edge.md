# 0306 Keep the learner page at the edge and purge it on publish

Accepted on 19 December 2026. Amends [0001](0001-one-worker-at-one-address.md) (no edge copy of the page) and
[0238](0238-immutable-edge.md). Keeps [0109](0109-the-way-out-of-a-bad-release.md) and [0113](0113-releases-need-no-session.md).

## Decision

Every file falls into one of three groups, and each group has one rule.

| Group | Files | Browser | Cloudflare edge |
| --- | --- | --- | --- |
| Named by their bytes | `/assets/`, `/content/` (Study and Listen audio lists included), `/releases/`, `/admin/assets/`, `/audio/` | One year, immutable. The service worker reuses a copy the browser already holds without asking. | Shared for a Worker version. `/audio/` stays private and uses its own colo cache (0239). |
| Changed by a deploy | `/sw.js`, the Admin shell, `/robots.txt` | Revalidated before every use: an unchanged file answers 304 with no body. | Not kept. The escape hatch of 0109 always reaches the Worker. |
| Changed by a publication | `/` and every learner route | Revalidated before every use, as before. | One copy per language, address and moved notice, tagged `learner-page`, for at most a day. Every commit and republish purges the tag at once and again 5 seconds later. |

The page goes through a second entrypoint, `LearnerPage`, because Workers Cache keys a response by path, query and
Worker version only. The host and `Accept-Language` are not in the key, so the Worker puts the language, the address
the page names and the moved notice in the query of its own call. The browser's ETag check stays in front of it.

A runtime that cannot purge stores nothing. Publishing the same release again purges again, which repairs a purge
that failed. The publisher still waits until the site serves the new generation (`tools/release/serving.mjs`).

## Why

Jean asked for immutable files wherever possible and, for the rest, a validator plus Cloudflare's instant purge, so
updates appear at once. The audio lists are already immutable: a new list is a new file named in a new release.
Only the page changes in place.

Measured with `npm run test:network` (local stand-in edge, 100 ms, Chromium, three runs, 19 December 2026):

| Journey | Before (2b00d94) | After |
| --- | --- | --- |
| Later launch | 27 requests, 23,099 bytes (two full `/sw.js` downloads) | 28 requests, 274 bytes (two 304s) |
| First install | 189 requests, 1,840,542 bytes, 17 revalidations of files already held | 172 requests, 1,829,149 bytes, none |

First card times did not change (launch median 176 ms before, 185 ms after, within noise; install 3.36 s to 3.39 s).
The page at the edge cannot be measured locally because Wrangler does not emulate Workers Cache. On the site, a hit
skips the D1 read (about 124 ms from São Paulo, measured 18 December) and, after a publication, the R2 read
(about 170 ms). It also removes D1 from the request every phone makes at launch.

## Costs and limits

- Each page request is two Worker requests (the router and the cached entrypoint). Cloudflare bills both at the
  standard rate. A hit costs no CPU and no D1 read.
- A purge uses the Free plan's purge rate limit. A publication needs two calls.
- If a purge is refused, phones see the release within a day at most. The publisher's serving check fails loudly,
  and publishing again purges again.
- A deploy starts every edge copy cold, because Workers Cache keeps a cache per Worker version. Sharing across
  versions (`cross_version_cache`) would keep immutable files warm, but `/sw.js` and the page could then outlive a
  deploy. Correctness wins: kept off.

## Rejected

- Keeping `/sw.js` at the edge for the Worker version. Safe in principle, but the escape hatch must not depend on
  how a cache key is built. The 304 already removes the bytes.
- `Vary: Accept-Language` on the page itself. Cloudflare compares header values verbatim, so each browser's string
  would be its own copy, and the host would still be missing from the key.
- Precompressed brotli level 11 objects. About 150 KB less per install, but it needs a second stored form of every
  object and changes how publication verifies digests. Not worth the risk to immutability now.
