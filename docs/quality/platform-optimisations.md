# Platform optimisation register

Created 13 December 2026. This is a living register, not a list of permanent browser facts.
Follow [commandments](../commandments.md#12-sustained-performance).

## Release review

Before every Fluent release and on relevant stable browser, OS, framework or tooling releases, review active
entries against supported versions. Record exact versions, device and installed mode, review date, source status,
reproduced baseline and candidate evidence, fallback test and decision: retain, simplify, remove, disable or
unverified. Link evidence from the release review. If a new workaround cannot be validated, leave it disabled.
For an existing workaround whose validation is missing, document the gap and assess the safe fallback before
release. Never bypass release gates. Remove obsolete special cases while preserving intended-behaviour tests.

Each adopted entry must record ID, date added and adoption date, owner, code location, ADR, browser/OS scope,
exact versions, evidence source and date, baseline and candidate measurements, fallback, regression tests,
security/correctness/accessibility/energy checks, last reviewed, review trigger and retirement condition.
Append dated review decisions. Prefer capability detection and behavioural tests over browser-version guesses.

## Research candidates

All added 13 December 2026; no new workaround is active or physically validated by this PR. Future experiment
authors own the evidence; release reviewers own revalidation. Exact affected versions are not established.

| ID | Source and hypothesis | Standard fallback and retirement condition |
| --- | --- | --- |
| PWA-01 | [Safari 60 FPS experiment, 20 Nov 2026](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit), [WebKit frame-rate explainer](https://webkit.github.io/explainers/animation-frame-rate/): distinguish callbacks, compositor presentation and panel refresh. Investigate native asynchronous scrolling and timelines before unconventional techniques. | Current Pointer Events/rAF/WAAPI engine; no busy polling or forced power-policy circumvention. Revalidate each iOS/WebKit release; retire when standard rendering is equivalent or benefit/energy/correctness fails. |
| PWA-02 | [React Aria swipeable sheet](https://react-aria.adobe.com/blog/sheet): native scroll snap and timelines may avoid per-frame JS. | Current sheet and card semantics; test focus, nested scrolling, cancellation, keyboard and reduced motion. Retire special cases when standard primitives suffice. |
| PWA-03 | [Pointer Events Level 3](https://www.w3.org/TR/pointerevents3/): coalesced and predicted input may improve tracking. | Current sampling; prediction visual only, never authoritative. Retire if jitter, energy or latency worsens. |
| PWA-04 | [CSS @property](https://developer.mozilla.org/en-US/docs/Web/CSS/@property): local non-inheriting properties or direct opacity may reduce invalidation. | Existing --swipe behaviour; measure style and compositor work. Remove if engine improvements make simpler code equivalent. |
| PWA-05 | [Prioritized Task Scheduling](https://developer.mozilla.org/en-US/docs/Web/API/Prioritized_Task_Scheduling_API): yield and defer background work. | Bounded interaction-aware scheduling fallback; retire compatibility path when supported baseline allows. |
| PWA-06 | [Reddit PWA discussion, 21 Jan 2026](https://www.reddit.com/r/PWA/comments/1qjgc6g/small_things_that_will_reduce_browser_feel_inside/): selectively avoid browser gestures that conflict with controls. | Existing overscroll, tap feedback and selection styling; preserve zoom, copy, links, focus and refresh/recovery. Remove restrictions when unnecessary. Reject blanket context-menu suppression and artificial splash delays. |
| PWA-07 | [Navigation preload](https://developer.mozilla.org/en-US/docs/Web/API/NavigationPreloadManager): may help network fallback. | Existing healthy offline snapshot path; no unnecessary network request. Retire if no net benefit. |
| PWA-08 | [Compression Dictionary Transport](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Compression_dictionary_transport): potential incremental transfer gains. | Ordinary compression and immutable delta downloads; verify CDN/browser support and cache correctness. Reject if savings do not justify complexity. |

## Existing input adaptations

Added 12 December 2026. Source review on 13 December 2026. The release reviewer owns both.
[Pointer Events](https://www.w3.org/TR/pointerevents3/) and [decision 0012](../decisions/0012-gestures.md)
describe input and the intended interactions. Run the named tests again before each release and when
iOS, Android, WebKit, Chromium, Svelte or Playwright changes. Playwright 1.66.0 with WebKit 27.2
and Chromium 160.0.8195.19 emulates the browser paths. Exact affected phone builds, physical latency
and energy benefit remain unknown. Record them with the next device pass.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `apps/learner/src/lib/edge-back.ts` (0fcf3ce) supplies the missing installed iOS back gesture | `tests/browser/gestures.spec.ts` checks return and cancellation, and that a drag reads the screen width once (again only if the viewport changes mid-drag). The Back button works without it. Remove when the installed shell provides equivalent navigation. |
| `apps/learner/src/lib/swipe.ts` (19369fc) cancels touch scrolling only during a captured drag | `tests/browser/study.spec.ts` checks touch and long text. Preserve scrolling, buttons and keys. Remove the non-passive listener when touch-action alone passes nested scroll and swipe checks on both phones. |

## Listen playback

Added 13 December 2026 with [decision 0071](../decisions/0071-listen-plays-one-long-playlist.md). Owner: whoever
changes Listen's player; the release reviewer checks it on a physical iPhone before each release that touches it.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `apps/learner/src/lib/listen-player.svelte.ts` plays a pass as blocks of 6 expressions, each one WAV made while the one before plays, switched inside the silent beat that ends a block. One recording for the whole list made the first sound wait for every file (about 100 for 9 expressions). | `tests/browser/listen.spec.ts` (Chrome and Safari in CI) plays across blocks and passes; R33, R34, R49 and R58 still hold per block. Not yet checked: the switch with the screen locked on a physical iPhone (Safari and the Home Screen app), Bluetooth, CarPlay and directions apps. Fallback: larger blocks (`BLOCK`, 10 to 15 minutes). Retire the blocks if a platform API lets a page queue the next recording for background playback without a switch. |
| `listen-player.svelte.ts` `respeed()` (decision [0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md), R104): a new speed rebuilds the playing block at that speed and switches to it at the same moment (`samePlace` in `listen-timeline.ts`). The speed is baked into the WAV because the wait must stay in real time while speech slows, so `playbackRate` alone cannot do it. | `listen.spec.ts` › a new speed applies at once (Chrome and Safari in CI). Not yet checked: the switch on a physical iPhone, which happens with the screen on (the speed is chosen on screen). Fallback: apply the speed from the next expression again (0071). |

## Browser guidance

Added 13 December 2026 with [decision 0074](../decisions/0074-home-screen-steps-point-at-the-button.md). Owner: the
release reviewer. Sources, read 13 December 2026: Apple's
[Safari on iPhone guide for iOS 26](https://support.apple.com/en-ae/guide/iphone/iph42ab2f3a7/26/ios) (More, then
Share; Share directly in the Bottom and Top layouts), the View More step used by
[pwa-install 0.7.0](https://github.com/khmyznikov/pwa-install/releases/tag/v0.7.0) and
[Safari 26's user agent](https://nielsleenheer.com/articles/2025/the-user-agent-string-of-safari-on-ios-26-and-macos-26/)
(reports iOS 18.6, `Version/26`). Not yet checked on a real iPhone: do that in the next device pass.

Updated 15 December 2026 with [decision 0119](../decisions/0119-harden-add-to-home-screen.md). Sources, read 14 and
15 December 2026: Apple's iOS 27 guide pages
[Bookmark a website in Safari on iPhone](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios)
(the Page Menu, then Share; Share alone in the Bottom and Top layouts),
[Turn a website into an app](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) (Apple's steps
include turning on Open as Web App), WebKit's
[News from WWDC25](https://webkit.org/?p=16993) ("By default, every website added to the Home Screen opens as a web
app", so Fluent's steps do not add it), Chrome's guide
[Installing web applications](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app) (the
Web Install API is "volatile", `beforeinstallprompt` is the fallback) and a
[report on Chrome and Edge 158](https://helpdeskgeek.com/edge-chrome-web-install-api-install-web-apps/) (desktop only).

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `homeScreenPath()` in `apps/learner/src/lib/platform.ts` reads Safari's `Version/` to place the Add to Home Screen arrow (the Page Menu at the left of the address bar from Safari 27, ⋯ at the bottom right in Safari 26, Share in the middle before it) and add the View More step, and knows in-app views by name | `platform.test.ts` and `tests/browser/home-screen.spec.ts` check each browser. Fallback: any other browser, an iPad or an unknown string gets the steps without an arrow. Revalidate with each iOS release; remove the arrow if Safari moves its buttons again, or the whole guide if Safari gains an install prompt. Not yet checked on a real iPhone: where the arrow lands on the Page Menu (about 116 pt from the left edge, measured on Apple's picture) on an SE and a Pro Max, and that the Open as Web App toggle shows on when Fluent is added. |
| `InstallSteps.svelte` shows the arrow only up to 449 pt wide: the iPhone Duo's outer screen is about 466 pt, its inner screen 626 pt, and a phone on its side is wider than 560 pt, and Safari lays its bar out another way on each (R128) | `home-screen.spec.ts` › a wide screen gets the steps without the arrow. Not yet checked on a real Duo or a rotated iPhone. Fallback: raise the limit. Retire with the arrow. |
| `home-screen.svelte.ts` takes Chrome's `beforeinstallprompt` on phones only, once per event, and never awaits before `prompt()`, which Chrome opens only during a tap; a refusal shows the browser's menu steps, closing the prompt waits two weeks, and an install is remembered in `fluent.prompts` (R126, R127, R129, R130) | `home-screen.spec.ts` with a stand-in prompt that accepts, closes or refuses. Not yet checked on a real Android phone in Chrome or Samsung Internet. Fallback: show the menu steps. Retire the `beforeinstallprompt` path if the browser's own install button is enough. |

## Adopted network delivery

| Field | NET-01: six downloads at once, with priority hints ([decision 0073](../decisions/0073-getting-the-most-from-http3.md)) |
| --- | --- |
| Added and adopted | 13 December 2026. Owner: the release reviewer. |
| Code | `FOREGROUND_SLOTS` and `fetchPriority()` in `apps/learner/src/sw/service-worker.ts`; background downloads moved to NET-02 ([0250](../decisions/0250-download-library-in-parallel.md)) |
| Scope | Any browser over HTTP/2 or HTTP/3 to `fluent.jfbaro.workers.dev` (Cloudflare's zone). The `priority` hint of `fetch()` is in Chrome 101 and later and Safari 17.2 and later; others ignore it. Cloudflare honours HTTP/3 priorities on every plan ([Cloudflare, 20 June 2023](https://blog.cloudflare.com/better-http-3-prioritization-for-a-faster-web)). Whether `workers.dev` answers over HTTP/3 was not checked from the cloud workspace. |
| Evidence | `npm run test:network` on 13 December 2026: Playwright 1.66.0, Chromium 160.0.8195.19, HTTP/2 stand-in edge with 100 ms and 250 ms per answer, 300 recordings. Download library 16.9 s to 8.8 s (100 ms, 5 runs each) and 39.0 s to 19.9 s (250 ms, 3 runs); offline ready after sign-in 2.68 s to 2.06 s and 5.88 s to 4.32 s. Requests unchanged. |
| Fallback | Without the hint the browser sends its default priority. Over HTTP/1.1 the browser itself holds requests to six per site. |
| Tests | `tests/browser/audio.spec.ts` (Download library, R48, R54), `updates.spec.ts` and `data.spec.ts` keep the coordinator's guarantees. |
| Checks | No change to what is verified or stored; no new origin; memory bounded by six files in flight (the largest about 1.3 MB). Fewer, shorter radio bursts for the same bytes. |
| Review | Before each release and when Chrome, Safari or Cloudflare change HTTP/3 or priorities. Confirm the number on a real iPhone and Android phone over mobile data. |
| Retire | Lower the numbers if a phone shows slower first audio or memory pressure; remove the hint if browsers drop it. |

| Field | NET-02: up to 64 background downloads that adapt, a recordings pass and Cloudflare's cache at the location ([decision 0250](../decisions/0250-download-library-in-parallel.md)) |
| --- | --- |
| Added and adopted | 18 December 2026. Owner: the release reviewer. |
| Code | `BACKGROUND_DOWNLOADS` and `nextWindow()` in `apps/learner/src/lib/download-window.ts`, `DownloadQueue` in `lib/download-queue.ts`, `httpCacheFor()` and `bulkOnce()` in `sw/service-worker.ts`; `worker/src/audio-pass.ts` and the edge cache in `worker/src/objects.ts` |
| Scope | Any browser over HTTP/2 or HTTP/3. The location's cache (Cache API, `caches.default`) works only on a custom domain (`fluent.barolab.dev`, `staging.fluent.barolab.dev`); on `workers.dev` it does nothing. It is per location and not tiered ([Cloudflare, How the cache works](https://developers.cloudflare.com/workers/reference/how-the-cache-works/)). |
| Evidence | Timings measured from São Paulo on 18 December 2026 (GRU, HTTP/3): Worker 16 to 29 ms, R2 about 174 ms, D1 about 124 ms. `npm run test:network` with those timings, Chromium 158.0.8127.88, 9,696 recordings of real sizes: Download library 805.8 s to 41.2 s (21.1 s when the location holds them); 16 at once 126.4 s, 32 at once 71.4 s; browser HTTP cache after the library 311.8 MB to 1.9 MB. |
| Fallback | A failing or crawling network halves the window down to four. Without the location's cache every recording comes from R2. Without the pass cookie the session is checked as before. |
| Tests | `worker/src/objects.test.ts` (pass, location cache, R250), `download-queue.test.ts`, `download-window.test.ts`, `library-download.test.ts`, `tests/browser/audio.spec.ts` (resume after a drop, R48, R54). |
| Checks | No change to what is verified or stored; one copy per recording on the phone; no new origin; the bucket stays private; memory bounded by 70 files in flight. |
| Review | Before each release. Confirm on a real iPhone and Android phone over Wi-Fi and mobile data that the card on screen still plays at once during Download library; check `Server-Timing` on staging for `pass` and `edge`. |
| Retire | Lower `most` if a real phone shows slower first audio, memory pressure or radio trouble; drop the location's cache if Cloudflare offers a cheaper tiered cache that still runs the sign-in check. |

## Record each adoption

Record the source URL, introduction date, code and owner, exact affected versions, reason, baseline
and measured change, fallback, regression tests, last validation, next review triggers and removal
condition. On review, record retain, simplify, disable or remove and link the evidence. Keep a
candidate out of production until its benefits and safety have been demonstrated.

## System type in the learner, 17 December 2026

The learner UI maintainer uses [WebKit system type](https://webkit.org/blog/3709/using-the-system-font-in-web-content/)
in the learner base stylesheet where WebKit accepts both the body text style and touch callouts. Other engines
use their default root size. The 20 px body previously stayed at 20 when the reference grew 30 percent.
It now reaches 26, 40 and 60 at 130, 200 and 300 percent in the browser tests (R184, R185, decision 0163).
Validated with simulated type changes in Playwright on 17 December. Still check Dynamic Type on a physical
iPhone in Safari and from the Home Screen at release review and on iOS changes. Remove the WebKit rule
when the browser default follows Dynamic Type directly.

## Sign-in keyboard clearance, 17 December 2026

The learner UI maintainer uses the [visual viewport](https://webkit.org/blog/9674/new-webkit-features-in-safari-13/)
in `apps/learner/src/lib/sign-in-keyboard.ts` ([0210](../decisions/0210-sign-in-keyboard.md)). It reads layout on
focus and viewport changes, never the entered value. It leaves pinch zoom and native AutoFill alone. With no API,
keep ordinary form scrolling. No additional requests.

R228 in `tests/browser/sign-in.spec.ts` failed before the change and passed after it with simulated keyboard
geometry in Playwright 1.66.0 on macOS 15.7.3, Chromium 160.0.8195.19 and WebKit 27.2. With a 390 by 844 pt
screen, a 58 pt top inset and a keyboard starting at 518 pt, the email field's bottom moved from 517 to 356 pt.
The toolbar started at 462 pt. The keyboard and insets were simulated. Check the actual toolbar and AutoFill in
Safari and the installed app at release review and after iOS changes. Remove the adjustment when normal browser
scrolling reliably exposes the full field above the toolbar at all supported sizes.
