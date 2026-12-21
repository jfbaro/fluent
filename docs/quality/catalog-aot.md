# Preparing the catalog before publication

21 December 2026 · [Decision 0461](../decisions/0461-compiled-catalog.md) · [All samples and release IDs](catalog-aot.json)

The phone can show the English example and its emphasis together, with less work
before the first card and a smaller offline install. First search varied. Keep
the existing budgets and treat the timings as measurements on one machine.

## Six changes, one at a time

Each row includes the preceding changes. The baseline already includes the
screen splitting in [0455](../decisions/0455-smaller-launch.md). All seven
production builds passed `npm run check:size`. Sizes are bytes. Offline counts
the required assets in the release manifest. Gzip sums the same files compressed
individually at level 9. Launch includes the largest interface translation.

| Stage | Commit | Change | Offline | Gzip | Launch JS gzip | All learner JS gzip |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| v0 | 49bdeff1 | Baseline | 5,134,552 | 1,850,900 | 120,736 | 210,465 |
| v1 | 63fca672 | Set punctuation before publishing | 5,148,907 | 1,852,918 | 120,654 | 210,377 |
| v2 | 4f9866bc | Share card order across translations | 4,938,865 | 1,714,948 | 120,737 | 210,459 |
| v3 | d2409b43 | Find the emphasized text during the build | 4,972,403 | 1,726,326 | 120,666 | 208,437 |
| v4 | cf8195e0 | Sort Library once for all phones | 4,987,333 | 1,733,810 | 120,688 | 208,465 |
| v5 | a12b9b47 | Mark the 265 cards needing full search normalization | 4,989,779 | 1,734,453 | 120,704 | 208,483 |
| v6 | 981243f1 | Prepare keys when reading the list | 4,989,768 | 1,734,425 | 120,688 | 208,455 |

The English catalog grew by 60,317 bytes. The three translation files shrank
by 201,365. The final install saves 144,784 bytes, or 116,475 with gzip.
Going straight from v0 to v6 changes 15 of 35 required objects, totalling
2,950,101 bytes or 1,016,724 with gzip. That estimate excludes HTML, the
manifest, HTTP overhead and optional recordings. Actual transfer depends on
the edge. The service worker and the audio index are unchanged.

## Offline measurements

Each cell gives the Chromium and WebKit medians in milliseconds, in that
order. Card, example and Library start at navigation. Bold and Portuguese
start when the English example appears. A zero means the same observer
callback within timer resolution. Search starts at the input event.

| Stage | First card | Example | Bold | Portuguese | Library | First search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| v0 | 241.8 / 80 | 300.1 / 85 | 53.1 / 12 | 66.1 / 8 | 335.6 / 91 | 10.8 / 4 |
| v1 | 213.4 / 73 | 212.2 / 80 | 29.5 / 9 | 24.8 / 5 | 277.8 / 84 | 9.2 / 5 |
| v2 | 223 / 73 | 244.2 / 77 | 29.4 / 8 | 21.7 / 6 | 239.3 / 79 | 10.5 / 5 |
| v3 | 218.1 / 75 | 256.5 / 82 | 0 / 0 | 35.2 / 4 | 279 / 81 | 9.4 / 5 |
| v4 | 237.9 / 82 | 235.6 / 79 | 0 / 0 | 23.8 / 4 | 258.9 / 70 | 10.5 / 7 |
| v5 | 228.1 / 73 | 265.2 / 76 | 0 / 0 | 31.5 / 4 | 193.3 / 82 | 10.9 / 6 |
| v6 | 225.6 / 74 | 231.6 / 80 | 0 / 0 | 26.7 / 5 | 235 / 77 | 10.4 / 5 |

After the catalog and audio index finished parsing, the median wait for the
card fell from 82.2 to 43.3 ms in Chromium and from 24 to 18 ms in WebKit.
After parsing the translation file, the wait for Portuguese fell from 32.1 to
0.3 ms and from 4 to 0 ms. These intervals include other page work.

### Variation

Each cell gives the middle half of the samples, then p95 and the maximum in ms.

| Browser | Measure | v0 | v6 |
| --- | --- | ---: | ---: |
| Chromium | First card | 202.6–312.1 / 417.4 / 583.9 | 169.7–260.6 / 299.6 / 339.2 |
| Chromium | Example | 245–322 / 721.7 / 741.7 | 203.4–354.4 / 440 / 493.2 |
| Chromium | Portuguese | 44.5–76.3 / 98.2 / 278.9 | 20.9–32.2 / 47.9 / 64.9 |
| Chromium | Library | 284.2–401.8 / 508.1 / 510.3 | 180–273.9 / 334.8 / 417.9 |
| Chromium | First search | 8.7–14.2 / 16.2 / 16.3 | 9.2–16 / 20.1 / 24.2 |
| WebKit | First card | 72–84 / 139 / 177 | 69–82 / 89 / 138 |
| WebKit | Example | 75–101 / 119 / 153 | 73–88 / 115 / 128 |
| WebKit | Portuguese | 7–11 / 15 / 16 | 4–7 / 8 / 10 |
| WebKit | Library | 77–113 / 175 / 182 | 67–90 / 104 / 151 |
| WebKit | First search | 4–5 / 7 / 8 | 4–5 / 6 / 6 |

First search took 1 ms longer at the WebKit median. Chromium p95 rose by
3.9 ms. A second run rotated only v0, v5 and v6 for 24 rounds. Search medians
were 13.5, 16.2 and 11.2 ms in Chromium and 5, 6 and 4 ms in WebKit. Library
opened in 242.9, 174 and 184.3 ms in Chromium and 76, 62 and 61 ms in WebKit.
Warming keys moves work into opening the list if it opens before idle time.
It helps the first input compared with v5. There is no consistent search
speedup over v0. The raw data keeps every outlier, including a 1,190 ms
WebKit Library open at v5.

## Method and limits

- Apple M1, macOS 15.7.3, Node 24.7.0, Playwright 1.66, Chromium
  160.0.8195.19 with 4× CPU slowdown and WebKit 27.2 at normal speed.
  Phone-sized tabs at 390 × 844, scale 2, Brazilian Portuguese. Other work
  on the Mac varied. Power, thermals and refresh rate were uncontrolled.
- Build each revision with the same dependencies, 3,189 cards, 9,567 Study
  clip references, no recordings fetched and an empty local study history.
  Use a separate browser context for each revision. Serve its production
  files on localhost, seed a test account and wait for the real service
  worker to verify the release. Set the context offline and stop the server.
- Discard one warm-up per route and revision. Rotate the starting revision
  each round. Keep 21 samples per route, revision and engine, using nearest
  ranks. All 882 measured navigations came from the service worker. The
  Library repeat adds 144. Each series in the JSON follows round order.
- Observe the first nonempty card, example for “circle back” and first
  Library entry in the DOM. Observe emphasis and the Brazilian Portuguese
  translation separately. Send “on the dot” on the first search, wait a
  microtask and verify the first result. These timings stop before any
  guarantee of a painted frame. They cover offline reloads in running
  browsers. Cold app launches, touch response, battery and installed
  Android and iPhone behaviour still need device measurements.
- An exploratory WebKit run lost its temporary cache between navigations.
  Keep a second blank page at the same origin holding the caches for each
  WebKit variant. The separate offline browser journey runs without that
  helper. No production code depends on the measurement setup.

## Compatibility

The [build test](../../tools/catalog/build-content.test.mjs) compares every
card, translation, search key, example split and Library position against the
source rules. The [reader test](../../apps/learner/src/lib/study/content.test.ts)
rejects mismatched order, language, schema and length. The [browser journey](../../tests/browser/library.spec.ts)
opens the same expression in all three translation languages while offline.

A separate local rehearsal on both engines used the old and new bundles
with fixture audio on the same Worker. After each update was ready, the
running page still had its original generation. With the network off, the next
navigation activated the new reader, displayed “on the dot” with its correct
emphasis and Portuguese meaning, then reopened Study. Republishing the
old release as the next generation passed the same checks in reverse.
