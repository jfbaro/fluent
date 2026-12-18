# 0250 Download library in under a minute, with one copy on the phone

**Status.** Accepted, 18 December 2026. Amends [0073](0073-getting-the-most-from-http3.md) (background downloads:
up to 64 at once that adapt to the network, instead of four) and sections 9.4 and 10.1 of the
[cache and offline spec](../architecture/cache-offline-release-spec.md). Keeps [0019](0019-cost-ceiling.md): a
request still reads R2 at most twice, and a clip served from Cloudflare's cache reads it not at all.

**Context.** The owner found Settings' Download library far too slow. A full library is 9,696 Study recordings,
294 MB, each a small file named by its content. The owner ruled out packing them into zip files: one file per
recording lets an update download only what changed ([0039](0039-immutable-releases.md)).

Measured on 18 December from the owner's Mac in São Paulo against staging (Cloudflare location GRU, HTTP/3), median
of sequential requests: the Worker alone answers in 16 to 29 ms; one R2 read adds about 174 ms (R2 has no region in
South America); one D1 query adds about 124 ms. Every recording needed both: a session lookup in D1, then the file
from R2. That is about 0.3 s per recording, four at a time, so about 13 minutes for the library.

`npm run test:network`, with those timings, found three more costs on the phone:

1. **Every recording was kept twice** (R250). The Worker sent recordings with
   `private, max-age=31536000, immutable`, and the service worker fetched with `cache: 'no-cache'`, so the
   browser's HTTP cache kept a copy beside the verified one in Cache Storage: 312 MB of HTTP cache for 293 MB of
   recordings.
2. **The queue sorted and searched the whole list for every file**: about 236 million steps for the library, 2.0 s
   of processor time, 1.25 s of it in one block at the start.
3. **One IndexedDB transaction for each verified file**: 8.5 s for the library in Chromium; in batches, 0.35 s.

The owner asked for 64 downloads at once that back off when the network struggles, for resuming that never fetches
a recording twice, for a download that is robust, and for nothing large on the phone besides the recordings
themselves (small control records are fine). A copy at Cloudflare's São Paulo location is welcome but not needed:
no warm-up step and no paid Cache Reserve.

**Decision.**

1. **A recordings pass instead of a D1 lookup per file.** The first recording a phone asks for is checked against
   its session as before. The answer carries a cookie, `fluent_audio` (`__Host-` on HTTPS, `HttpOnly`,
   `SameSite=Strict`), that holds an expiry time one hour away and an HMAC-SHA-256 of it with the session pepper
   (`worker/src/audio-pass.ts`). Later recordings check that signature at the Cloudflare location, without D1. An
   expired pass falls back to the session, which brings a new one. Only `/audio/*` accepts the pass, and signing out
   removes it. A session ended elsewhere (Sign out everywhere, a blocked account) can still download recordings for
   up to an hour. Recordings are the same for every learner and hold nothing private; the gate exists so that
   strangers cannot spend the account's free requests (0019).
2. **A copy at Cloudflare's location.** On a custom domain (`fluent.barolab.dev`, `staging.fluent.barolab.dev`),
   after reading a whole recording from R2 the Worker keeps a public copy, with no cookie, in that location's cache
   (`caches.default`, after the answer is sent). The next request for it at that location, once its session or pass
   is checked, is answered from there without R2. HEAD requests, byte ranges and missing files go to R2 as before.
   Nothing is warmed up: the first learner at a location pays the R2 trip, and Cloudflare may drop a copy at any
   time. On `workers.dev` the cache does nothing and every recording comes from R2.
3. **One copy on the phone.** Recordings are sent with `Cache-Control: private, no-store`, and the service worker
   fetches them with `cache: 'no-store'`. The verified copy in Cache Storage is the only one. Phones still on an
   older service worker get the header too. Code and text keep the revalidation that turns an update check into a
   304 (0073).
4. **Up to 64 background downloads that adapt.** The card on screen and the next ones keep six downloads of their
   own that background work never takes, and still send a high priority hint. Updates and Download library share a
   window that starts at 64, halves when a download fails or takes longer than 15 s, grows by one with each file
   that arrives, and never goes below four (`lib/download-window.ts`).
5. **A queue that costs nothing per file** (`lib/download-queue.ts`): one line per priority and a map by address.
   The library's bookkeeping takes 13 ms instead of 2.0 s.
6. **Verified records a quarter of a second at a time**, in one transaction, and at once when the library is
   complete. A record lost when the worker stops in that quarter second only means that file is downloaded again.
7. **Resume never fetches a recording twice.** Every round takes only the files not yet verified. A round that ends
   with files missing while the phone is online starts again by itself after 5 s, waiting twice as long after each
   round that brings nothing, and stops after five of those (Resume then shows). Offline, it waits for the
   connection. The app resumes a download the learner turned on when it launches and when it comes back online.
8. **Room first.** Before it starts, Download library compares the missing bytes plus headroom (the greater of
   20 MB or 10%, spec 10.1) with `navigator.storage.estimate()`. When the phone is short it says how much to free,
   in the four app languages, and starts nothing. It asks for persistent storage when it starts.
9. Cleanup is unchanged: after a healthy launch, files no release still needs are removed (spec 10.2).

The Worker names its trips in `Server-Timing` (`session`, `pass`, `edge`, `r2;dur=`), which shows on staging which
path answered and lets `test:network` add the São Paulo timings to the local Worker. It names no account.

**Results.** `npm run test:network` (`tests/perf/network.mjs`) on 18 December 2026: Playwright's Chromium
158.0.8127.88, phone screen, HTTP/2 stand-in for Cloudflare, `DELAY_MS=16 D1_MS=124 R2_MS=174`, a library with the
real sizes of all 9,696 Study recordings (294 MB of random bytes), one run each (the run before took 13 minutes).
Before is `6a0af50`.

| Journey | Before | After |
| --- | ---: | ---: |
| Download library, location's cache empty | 805.8 s | 41.2 s |
| Download library, location holds the recordings | (no cache) | 21.1 s |
| D1 session lookups in Download library | 9,666 | 0 |
| R2 reads in Download library | 9,666 | 9,666 cold, 0 warm |
| First install: offline ready after sign-in | 6.5 s | 3.4 s |
| First install: D1 session lookups | 30 | 6 |
| Phone after the library: Cache Storage | 303.4 MB | 303.4 MB |
| Phone after the library: browser HTTP cache | 311.8 MB | 1.9 MB |
| Phone after the library: IndexedDB | 3.7 MB | 2.9 MB |
| Phone after the library: on disk, all three | 659 MB | 328 MB |

With the location's cache empty, 16 at once took 126.4 s, 32 took 71.4 s and 64 took 41.2 s. With the
recordings at the location the run was held back by this computer's processor (checking SHA-256 and writing Cache
Storage), not by the network model.

Besides the 293 MB of recordings and 3 MB of code and text, the phone keeps about 7 MB of Cache Storage
bookkeeping and 2.9 MB of verification records, about 3%. The disk adds its own rounding for one file per entry.

Phones still on an older release benefit as soon as the Worker is deployed: no D1 trip per recording and no second
copy. At four at a time and about 0.19 s per recording that is roughly 8 minutes instead of 13 (estimated, not
measured). The window, the queue, the batched records and resuming arrive with the new service worker.

**Not done, and why.**

- **Zip or pack files.** Declined by the owner; content-named files keep updates small (0039).
- **Warm-up and Cache Reserve.** Not needed (owner), and Cache Reserve is paid ([0026](0026-free-tiers-only.md)).
- **Workers Caching.** It answers without running the Worker, so without the sign-in check, and counts every cached
  answer as a request against the 100,000 a day.
- **Static Assets or a public bucket.** Both would publish the recordings to anyone, and 0019 keeps the bucket
  private. Static Assets also allow 20,000 files per version on the free plan.
- **A signed address per recording.** It would change the address that Cache Storage and the release manifests use;
  a cookie keeps every address as it is.
- **More than 64.** On a phone the radio's bandwidth comes first; 294 MB at 300 Mbit/s is about 8 s.

**Costs.** One request per recording, as before. D1 reads fall from one per recording to about one an hour per
phone. R2 reads fall wherever a location already holds a recording. Two Cache API calls per request (the free plan
allows 50). Memory holds at most 70 files in flight; recordings average 30 KB.

**Not verified.** On real phones (iPhone Safari, Android Chrome) over Wi-Fi and mobile data; on staging, that
`Server-Timing` shows `edge` for a recording a second phone fetches at the same location; that the card on screen
still plays at once on a real phone while 64 downloads run (it has its own slots and the high priority hint).
