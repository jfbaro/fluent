# 0073 Getting the most from HTTP/3 on workers.dev

**Status.** Accepted, 13 December 2026. Refines [0019](0019-cost-ceiling.md) (a whole file now takes one R2 read)
and amends the download coordinator in the [cache and offline spec](../architecture/cache-offline-release-spec.md)
(section 9.4: six downloads at once instead of three). Amended by [0250](0250-download-library-in-parallel.md):
background downloads now share a window of up to 64 that adapts to the network, and the card on screen keeps six.

**Context.** The owner asked to tune the app and its Cloudflare setup to get the most from HTTP/3. HTTP/3 carries
many requests on one connection without a lost packet holding up the others, sets the connection up sooner and keeps
it when a phone moves between Wi-Fi and mobile data. It does not remove round trips. An app gains from it by asking
for files in parallel, by not downloading what it already has, and by not adding trips on the server.

Fluent is served at `fluent.jfbaro.workers.dev`, on free plans. On `workers.dev` Cloudflare owns the zone: HTTP/3,
0-RTT, Early Hints, compression rules (zstd) and "Respect strong ETags" are zone settings the owner cannot change
without a custom domain, which costs money ([0026](0026-free-tiers-only.md)). Everything the app needs is already
on that one origin (code, fonts, catalog, recordings, API; the human check only on Sign in), so a phone opens one
connection.

**Measured.** `npm run test:network` (`tests/perf/network.mjs`, added here) puts a stand-in for Cloudflare's edge in
front of the local Worker: HTTP/2 over TLS, so every request shares one connection as over HTTP/3; text compressed
on the fly with the strong ETag made weak, as Cloudflare does; every answer held 100 ms (and 250 ms) for the trip to
the edge and on to D1 and R2. Chromium 160, phone screen, 300 recordings of 28 to 38 KB. It found three things:

1. **304 never happened.** Cloudflare turns the Worker's `ETag: "x"` into `W/"x"` when it compresses (seen on the
   live page on 13 December). The browser sends `W/"x"` back in `If-None-Match`, and the Worker compared it as
   text, so it never matched. Every update check downloaded the page again and read R2, and a first install
   downloaded the code and the catalog twice: once for the page, once more for the service worker, which checks with
   the server before it keeps a verified copy. That was 405 KB of 1,494 KB (R71).
2. **Downloads waited in line.** The service worker ran at most three downloads at once, and two for updates and
   Download library. The spec chose three to start with; it suits HTTP/1.1. Over HTTP/2 and HTTP/3 the files share
   one connection, so most of the time went to waiting for each answer, not to moving bytes.
3. **Two trips to storage for each file.** The Worker asked R2 for a file's details (`head`) and then for the file
   (`get`), one after the other. R2 has no region in South America (Cloudflare points São Paulo at eastern North
   America), so for a learner in Brazil each trip crosses the continent and adds its time to every file. This cannot
   be measured locally, where R2 answers at once.

**Decision.**

- `If-None-Match` is compared the way HTTP says (weakly, a list or `*`), in one function, `notModified()` in
  `worker/src/http.ts`, for the learner page and every file.
- A whole file is one R2 read: `get` brings its details with it. A HEAD request and a byte range still read the size
  first, so no request reads R2 more than twice (0019).
- The service worker runs six downloads at once: up to four for updates and Download library, and two always free
  for the card on screen. Each request carries a priority hint: high for the card on screen, low for updates and
  Download library. Browsers pass it to Cloudflare as an HTTP/3 priority, which Cloudflare honours on every plan, so
  a recording the learner taps goes ahead of background files on the same connection. A browser without the hint
  ignores it.

**Results** (median of 5 runs at 100 ms, 3 runs at 250 ms; requests unchanged: 42 for an install, 12 for a launch):

| Journey | Before | After |
| --- | ---: | ---: |
| First install: bytes downloaded | 1,494 KB | 1,089 KB |
| First install: offline ready, 100 ms | 2.68 s | 2.06 s |
| First install: offline ready, 250 ms | 5.88 s | 4.32 s |
| First install: first card after sign-in | 1.44 s | 1.43 s |
| Later launch: update check | page downloaded, R2 read | 304, no R2 read |
| Download library, 291 recordings, 100 ms | 16.9 s | 8.8 s |
| Download library, 291 recordings, 250 ms | 39.0 s | 19.9 s |

At 250 ms a full library of 8,155 Study recordings would take about 9 minutes instead of 18, unless the phone's
bandwidth runs out first.

**Not done, and why.**

- **Fewer, bigger files.** Over HTTP/2 and HTTP/3 many small files cost little, and files named by their content let
  an update download only what changed ([0039](0039-immutable-releases.md)).
- **103 Early Hints and more preloads.** Early Hints is a zone setting, and a Worker cannot send a 103. An installed
  app opens from the phone with no request at all, so hints would only help a first visit, whose scripts the page
  already preloads (`modulepreload`).
- **Caching at the edge.** The Cache API does nothing on `workers.dev`. The newer Workers caching would count each
  file twice against the 100,000 requests a day (the gate that checks sign-in and the cached part behind it) and
  needs care with signed-in files. It belongs with the triggers in [scale](../operations/scale.md).
- **Brotli at its highest level, stored beside each file.** About 15% smaller catalog and recording lists and 9%
  smaller code than Cloudflare's quick compression, about 150 KB less on a first install. It needs a second stored
  copy of each file and a change to publishing, so it gets its own decision if it is wanted.
- **zstd, 0-RTT, strong ETags, compression dictionaries** ([register](../quality/platform-optimisations.md) PWA-08).
  Zone settings or more machinery for little gain; not on a free `workers.dev` address.
- **Checking `/sw.js` once per launch instead of twice.** Already a scale trigger; both checks are 304s.

**Consequences.** A first install downloads 27% less and is ready offline sooner; an update check downloads nothing
when nothing changed and reads R2 one time less per launch; Download library is about twice as fast on a slow or
distant connection. Files cost one R2 read instead of two. This is the stand-in edge over HTTP/2, not a phone over
real HTTP/3: the real-phone pass ([0010](0010-parked-items.md)) should confirm six downloads at once, and the release
review keeps the register entry NET-01 current. `npm run test:network` measures again.
