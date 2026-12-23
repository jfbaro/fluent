# Platform optimisation register

Created 13 December 2026. This is a living register, not a list of permanent browser facts.
Follow [commandments](../commandments.md#7-performance).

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

### Release review on 21 December 2026

Compared 7065bd09 and a335086c in tabs on an Apple M1, macOS 15.7.3,
Node 24.7.0, Svelte 5.60.2 and Playwright 1.66.0. Chromium 160.0.8195.19
and WebKit 27.2 each ran with phone and desktop settings.

- Keep the input paths. Both phone profiles could pan. Both desktop
  profiles and both phones without snap kept pointer tracking. Both
  honoured Reduce Motion and kept focus after a simulated haptic tick.
- Keep the idle timer. Only Chromium exposed the idle callback. Both ran
  the fallback without it. Without the visual viewport the form kept its
  ordinary scrolling. Keep the install menus and type rules until checked
  on phones. WebKit still capitalised language names in Portuguese and Spanish.
- Both exposed standard pitch control. Neither exposed the old prefixed
  name in this run. Check older supported iPhones before removing that write.
  Keep Listen's blocks and timing. Check the actual switch with the screen
  locked. Keep Google collection across views. [R464](regressions.md)
  verifies which one receives the session without aborting the first navigation.
- Keep the network and Worker settings. The local cache tests use stand-ins.
  Edge hits, real mobile throughput, installed mode, assistive speech, power
  use and displayed frames at 90 and 120 Hz remain unverified here. The
  review triggers and removal conditions below still apply.

[Decision 0457](../decisions/0457-local-pronunciation.md)
added a privacy check in `lib/study/device-voice.ts` on 21 December.
The audio maintainer checks [localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)
with R439 on each speech engine change. In the earlier build a remote or
unknown voice could receive a personal expression. In both engines the new
build declined those test voices. With no known local US English voice,
show the text and the installation hint. Keep that rule unless the platform
can guarantee local speech another way. Simulated voices cannot verify
the operating system's own handling of speech.

## Research candidates

All added 13 December 2026; no new workaround is active or physically validated by this PR. Future experiment
authors own the evidence; release reviewers own revalidation. Exact affected versions are not established.

| ID | Source and hypothesis | Standard fallback and retirement condition |
| --- | --- | --- |
| PWA-01 | [Safari 60 FPS experiment, 20 Nov 2026](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit), [WebKit frame-rate explainer](https://webkit.github.io/explainers/animation-frame-rate/): distinguish callbacks, compositor presentation and panel refresh. Investigate native asynchronous scrolling and timelines before unconventional techniques. | Reviewed 18 December 2026 in [0295](../decisions/0295-motion-on-both-phones.md). Keep stable stacking contexts on the Study card and release label (R297). Current Pointer Events/rAF/WAAPI engine; no busy polling or forced power-policy circumvention. The native pan tried in 0423 was retired by 0470 (see below). |
| PWA-02 | [React Aria swipeable sheet](https://react-aria.adobe.com/blog/sheet): native scroll snap and timelines may avoid per-frame JS. | Current sheet and card semantics; test focus, nested scrolling, cancellation, keyboard and reduced motion. Retire special cases when standard primitives suffice. |
| PWA-03 | [Pointer Events Level 3](https://www.w3.org/TR/pointerevents3/): coalesced and predicted input may improve tracking. | Current sampling; prediction visual only, never authoritative. Retire if jitter, energy or latency worsens. |
| PWA-04 | [CSS @property](https://developer.mozilla.org/en-US/docs/Web/CSS/@property): local non-inheriting properties or direct opacity may reduce invalidation. | Existing --swipe behaviour; measure style and compositor work. Remove if engine improvements make simpler code equivalent. |
| PWA-05 | [Prioritized Task Scheduling](https://developer.mozilla.org/en-US/docs/Web/API/Prioritized_Task_Scheduling_API): yield and defer background work. | Bounded interaction-aware scheduling fallback; retire compatibility path when supported baseline allows. |
| PWA-06 | [Reddit PWA discussion, 21 Jan 2026](https://www.reddit.com/r/PWA/comments/1qjgc6g/small_things_that_will_reduce_browser_feel_inside/): selectively avoid browser gestures that conflict with controls. | Existing overscroll, tap feedback and selection styling; preserve zoom, copy, links, focus and refresh/recovery. Remove restrictions when unnecessary. Reject blanket context-menu suppression and artificial splash delays. |
| PWA-07 | [Navigation preload](https://developer.mozilla.org/en-US/docs/Web/API/NavigationPreloadManager): may help network fallback. | Existing healthy offline snapshot path; no unnecessary network request. Retire if no net benefit. |
| PWA-08 | [Compression Dictionary Transport](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Compression_dictionary_transport): potential incremental transfer gains. | Ordinary compression and immutable delta downloads; verify CDN/browser support and cache correctness. Reject if savings do not justify complexity. |

### PWA-01 Study, 20 December 2026, retired 21 December 2026

[0423](../decisions/0423-study-in-layers.md) let the browser pan the study card sideways on touch screens while
script supplied the tilt. Its own exit rule applied on the first phone check: on staging 34 the owner found the
gesture unnatural and saw flicker on an iPhone. Filmed frame by frame in Chromium, the next card stood off to one
side for several frames after each release, then jumped into place.
[0470](../decisions/0470-the-card-moves-itself-and-comes-up-from-the-stack.md) retires the pan:
`canPanCard`, the scroll rail and the passive touch tracking are gone. Touch and mouse share the pointer path again.
R480 checks that no scroll container carries the card. Do not bring the pan back without a physical-phone trace
that shows the card and its tilt in the same frame, before and after a release.

## Existing input adaptations

Added 12 December 2026. Source review on 13 December 2026. The release reviewer owns both.
[Pointer Events](https://www.w3.org/TR/pointerevents3/) and [decision 0012](../decisions/0012-gestures.md)
describe input and the intended interactions. Run the named tests again before each release and when
iOS, Android, WebKit, Chromium, Svelte or Playwright changes. Playwright 1.66.0 with WebKit 27.2
and Chromium 160.0.8195.19 emulates the browser paths. Exact affected phone builds, physical latency
and energy benefit remain unknown. Record them with the next device pass.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `apps/learner/src/lib/platform/edge-back.ts` (0fcf3ce) supplies the missing installed iOS back gesture | `tests/browser/gestures.spec.ts` checks return and cancellation, and that a drag reads the screen width once (again only if the viewport changes mid-drag). The Back button works without it. Remove when the installed shell provides equivalent navigation. |
| `apps/learner/src/lib/study/swipe.ts` (19369fc) cancels touch scrolling only during a captured drag | `tests/browser/study.spec.ts` checks touch and long text. Preserve scrolling, buttons and keys. Remove the non-passive listener when touch-action alone passes nested scroll and swipe checks on both phones. |

## Listen playback

Added 13 December 2026 with [decision 0071](../decisions/0071-listen-plays-one-long-playlist.md). Owner: whoever
changes Listen's player; the release reviewer checks it on a physical iPhone before each release that touches it.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `apps/learner/src/lib/listen/listen-player.svelte.ts` plays a pass as blocks of 6 expressions, each one WAV made while the one before plays, switched inside the silent beat that ends a block. One recording for the whole list made the first sound wait for every file (about 100 for 9 expressions). | `tests/browser/listen.spec.ts` (Chrome and Safari in CI) plays across blocks and passes; R33, R34, R49 and R58 still hold per block. Not yet checked: the switch with the screen locked on a physical iPhone (Safari and the Home Screen app), Bluetooth, CarPlay and directions apps. Fallback: larger blocks (`BLOCK`, 10 to 15 minutes). Retire the blocks if a platform API lets a page queue the next recording for background playback without a switch. |
| `listen-player.svelte.ts` `respeed()` (decision [0099](../decisions/0099-listen-plays-missed-expressions-then-the-whole-catalog.md), R104): a new speed rebuilds the playing block at that speed and switches to it at the same moment (`samePlace` in `listen-timeline.ts`). The speed is baked into the WAV because the wait must stay in real time while speech slows, so `playbackRate` alone cannot do it. | `listen.spec.ts` › a new speed applies at once (Chrome and Safari in CI). Not yet checked: the switch on a physical iPhone, which happens with the screen on (the speed is chosen on screen). Fallback: apply the speed from the next expression again (0071). |
| `lib/listen/listen-entry.ts` `tabTapped()` and `listen-player.svelte.ts` `play()` (decision [0533](../decisions/0533-listen-opens-on-the-player.md)): the tap itself plays a silent sound on the player's one `<audio>` element, before anything is awaited, because an iPhone allows sound only from a tap and only on the element it touched. The recording plays on that element when it is ready. | `listen.spec.ts` › silent until Play and Play when opened (Chrome and Safari in CI). Not yet checked: a physical iPhone, in Safari and from the Home Screen, with the ring switch on silent and after a first download longer than a few seconds. Fallback: the phone refuses, the player pauses and says to tap Play. |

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

Reviewed 18 December 2026 for [0294](../decisions/0294-keep-install-steps.md) and
[0296](../decisions/0296-phone-install-menus.md). The release reviewer checks the [Chrome menu](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en),
[Firefox](https://support.mozilla.org/en-US/kb/use-web-apps-firefox-android), [Samsung Internet](https://community.samsung.com/uk/conversations/other-smartphones/save-page-to-home-scrren/eu_10144051)
and [Safari layouts](https://github.com/wlkr-si/pwa/blob/main/docs/screens.md) at each release and when those browsers change.
InstallSteps uses the generic menu for unknown Android browsers and keeps the embedded browser route first.
Since [0360](../decisions/0360-android-steps-say-where.md) Chrome's item name follows its major version (Install and
create shortcut from 150), and each step says where the menu sits; check both when Chrome changes its menu.
Since [0361](../decisions/0361-drawn-install-steps.md) `InstallScene.svelte` draws those same buttons and menus; when a
browser moves one, change the drawing with the words.
R294 and R296 cover a late offer and the Galaxy menu. The profiles exercise Fluent's choices only.
Check the actual menu and final launcher confirmation on physical phones. Retire a hint when the browser
offers a consistent native route or the wording changes.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `homeScreenPath()` in `apps/learner/src/lib/platform/platform.ts` reads Safari's `Version/` to place the Add to Home Screen arrow (the Page Menu at the left of the address bar from Safari 27, ⋯ at the bottom right in Safari 26, Share in the middle before it) and add the View More step, and knows in-app views by name | `platform.test.ts` and `tests/browser/home-screen.spec.ts` check each browser. Fallback: any other browser, an iPad or an unknown string gets the steps without an arrow. Revalidate with each iOS release; remove the arrow if Safari moves its buttons again, or the whole guide if Safari gains an install prompt. Not yet checked on a real iPhone: where the arrow lands on the Page Menu (about 116 pt from the left edge, measured on Apple's picture) on an SE and a Pro Max, and that the Open as Web App toggle shows on when Fluent is added. |
| `InstallSteps.svelte` shows the arrow only up to 449 pt wide: the iPhone Duo's outer screen is about 466 pt, its inner screen 626 pt, and a phone on its side is wider than 560 pt, and Safari lays its bar out another way on each (R128) | `home-screen.spec.ts` › a wide screen gets the steps without the arrow. Not yet checked on a real Duo or a rotated iPhone. Fallback: raise the limit. Retire with the arrow. |
| `home-screen.svelte.ts` takes Chrome's `beforeinstallprompt` on phones only, once per event, and never awaits before `prompt()`, which Chrome opens only during a tap; a refusal shows the browser's menu steps, closing the prompt waits two weeks, and an install is remembered in `fluent.prompts` (R126, R127, R129, R130) | `home-screen.spec.ts` with a stand-in prompt that accepts, closes or refuses. Not yet checked on a real Android phone in Chrome or Samsung Internet. Fallback: show the menu steps. Retire the `beforeinstallprompt` path if the browser's own install button is enough. |

## Adopted network delivery

| Field | NET-01: six downloads at once, with priority hints ([decision 0073](../decisions/0073-getting-the-most-from-http3.md)) |
| --- | --- |
| Added and adopted | 13 December 2026. Owner: the release reviewer. |
| Code | `MAX_CONCURRENT`, `BULK_SLOTS` and `fetchPriority()` in `apps/learner/src/sw/downloads.ts` |
| Scope | Any browser over HTTP/2 or HTTP/3 to `fluent.jfbaro.workers.dev` (Cloudflare's zone). The `priority` hint of `fetch()` is in Chrome 101 and later and Safari 17.2 and later; others ignore it. Cloudflare honours HTTP/3 priorities on every plan ([Cloudflare, 20 June 2023](https://blog.cloudflare.com/better-http-3-prioritization-for-a-faster-web)). Whether `workers.dev` answers over HTTP/3 was not checked from the cloud workspace. |
| Evidence | `npm run test:network` on 13 December 2026: Playwright 1.66.0, Chromium 160.0.8195.19, HTTP/2 stand-in edge with 100 ms and 250 ms per answer, 300 recordings. Download library 16.9 s to 8.8 s (100 ms, 5 runs each) and 39.0 s to 19.9 s (250 ms, 3 runs); offline ready after sign-in 2.68 s to 2.06 s and 5.88 s to 4.32 s. Requests unchanged. |
| Fallback | Without the hint the browser sends its default priority. Over HTTP/1.1 the browser itself holds requests to six per site. |
| Tests | `tests/browser/audio.spec.ts` (Download library, R48, R54), `updates.spec.ts` and `data.spec.ts` keep the coordinator's guarantees. |
| Checks | No change to what is verified or stored; no new origin; memory bounded by six files in flight (the largest about 1.3 MB). Fewer, shorter radio bursts for the same bytes. |
| Review | Before each release and when Chrome, Safari or Cloudflare change HTTP/3 or priorities. Confirm the number on a real iPhone and Android phone over mobile data. |
| Retire | Lower the numbers if a phone shows slower first audio or memory pressure; remove the hint if browsers drop it. |

### Full library on a phone (0303)

On 19 December 2026 the download coordinator kept NET-01 for normal use
and gave the explicit download a separate group. See the [measurement
and limits](../decisions/0303-library-download.md). A slow group halves
the next group. Failed downloads stop. An unavailable storage estimate
leaves the decision to the cache write. The release reviewer should
return the limit to four if playback or Study slows during downloads,
or a new measurement shows no benefit. Check a real phone on Wi-Fi and
again after losing the connection.

On 20 December 2026 the groups became a sliding window of up to 128
files ([0350](../decisions/0350-library-window.md)). Each cold
recording waits 0.15 to 0.4 s for R2 from São Paulo, so idle slots set
the pace. Return to 64 if Study or playback slows during a download.
The same day Study's recordings started to come in about 256 packs, 16
at a time ([0351](../decisions/0351-library-packs.md)); the window
still carries the recordings outside any pack. Measure a real phone
once it reaches staging.

## Engine adaptations in the code, 19 December 2026

Registered on 19 December 2026 during the code review of the bar-raiser pass. Each one was already in `main` with
a comment beside it. The release reviewer owns them. Each row names the code, the engine behaviour it answers,
the fallback and when to remove it. Detection is by capability wherever the browser offers one, and by
`platform()` in `apps/learner/src/lib/platform/platform.ts` only where it does not. Not yet re-measured on a real phone.

| Code and engine behaviour | Fallback, test and removal |
| --- | --- |
| `keepPitch()` in `lib/audio.svelte.ts` also sets `webkitPreservesPitch`: Safari reads the prefixed name. | Unprefixed `preservesPitch` everywhere else. `listen.spec.ts` speed tests. Remove when Safari reads the standard name. |
| `lib/audio.svelte.ts` unlocks sound from the first tap (decision 0129): iOS Safari plays sound that no tap started only after a tap has played some. | Elsewhere the unlock is a no-op. `audio.spec.ts`. Remove when WebKit allows media started after a user gesture in the same session. |
| `hapticTick()` in `lib/platform/haptics.ts` clicks a hidden `<input type="checkbox" switch>` on iPhone: Safari has no Vibration API, and iOS 18 plays the switch haptic. | `navigator.vibrate` where present, nothing elsewhere. Both respect the phone's haptic settings. Remove when Safari ships a haptics or vibration API. |
| `whenIdle()` in `lib/platform/idle.ts` falls back to a 200 ms delay: Safari has no `requestIdleCallback`. | `requestIdleCallback` where present. Remove the fallback when WebKit ships it. |
| `sendLink()` in `lib/share.ts` calls `navigator.share` before any `await`: Safari opens the share sheet only inside the tap. | The clipboard when there is no share sheet. `share.spec.ts`. Keep while any engine needs transient activation for Web Share. |
| `screens/SignInCode.svelte` keeps the hidden code field painted (never `opacity: 0`), R285: iOS Safari shows no Paste callout on a transparent field. Its 16 px font stops iOS zooming into the field. | Same field everywhere. `sign-in.spec.ts` (R285). Remove when iOS offers Paste on an invisible field and no longer zooms below 16 px. |
| `components/ListenMenu.svelte` removes the focus ring after a tap, keyboard focus keeps it: WebKit draws a keyboard ring on the checked row after a tap. | `:focus-visible` rules stay. Remove when WebKit matches Chromium's focus-visible heuristics for buttons. |
| `components/Sheet.svelte` draws the focus ring on a text-only sheet's reading area only when the control that opened the sheet had a keyboard's focus, or once a key is pressed inside (R514): Safari on iPhone leaves nothing focused after a tap, and the browser then rings the area the sheet focuses. | Chrome already inherits the ring from the opener. `accessibility.spec.ts` (R514). Remove when WebKit matches Chromium's focus-visible heuristics after a tap. |
| `stackPose()` in `lib/study/card-turn.ts` ends a finished lift itself before it reads where the card beneath lies (R583): until the next frame, Safari's `getComputedStyle` answers for a transition that has just ended with a value from early in it. | Elsewhere the lift has already ended and the call changes nothing. `gestures.spec.ts` R583. Remove when WebKit answers with the end value. |
| `Segmented.svelte` in `packages/shared` sizes the hidden bold label with a 1 px line height (0255): WebKit otherwise includes it in the selected width. | Same markup everywhere. `layout.spec.ts`. Review on each WebKit release. |
| `afterReturn` in `lib/progress/progress-sync.ts` waits 2 s after the app comes back on screen or online: iOS refuses a request sent at once ("Load failed"). | The next retry would send it anyway. `progress-sync.test.ts`. Remove when iOS sends a request made on `visibilitychange` at once. |
| `screens/Study.svelte` lets a ResizeObserver callback finish before it switches the scrolling area (R197): WebKit can drop the next notification. | Same code everywhere. `layout.spec.ts` (R197). Review on each WebKit release. |
| `lib/settings.svelte.ts` copies each choice to `localStorage` before IndexedDB has it: Chrome drops an IndexedDB write on an immediate reload. | Applied on the next start if still pending. `settings.spec.ts`. Keep: it costs one small synchronous write. |
| `languageName()` in `lib/i18n/i18n.svelte.ts` lowers the first letter in Portuguese, Spanish and French (R92): Safari's `Intl.DisplayNames` capitalises the name, as for a menu. | Other engines already give lower case. `listen.spec.ts` (R92). Remove when Safari follows CLDR's in-sentence casing. |
| `packages/shared/src/base.css` paints a filled field in its own colours (0522): Chrome on iPhone adds `[chrome-autofilled] { background-color: #E8F0FE !important }` to the page, and Chrome and Safari tint a field in their style sheets, also `!important`. | Same fields everywhere, no browser name. `accessibility.spec.ts` (R512) in Chrome, both ways; Safari's tint and Chrome on a real iPhone by hand (iPhone script, step 9). Remove when a page can set the tint, or Chrome on iPhone stops adding its rule. |
| `screens/Welcome.svelte` holds the sample recording whole before the tap (0092): Safari plays a file from a server only in byte ranges, which Fluent serves for catalog recordings only. | A blob URL plays everywhere. `first-open.spec.ts`. Remove if the sample is served with byte ranges. |
| `screens/SignIn.svelte` and `SignInGoogle.svelte` collect a Google sign-in started in a sheet: an installed iPhone app opens Google in a separate sheet whose cookies the app does not share. | A browser tab returns to the page as usual. `sign-in.spec.ts`. Keep while installed iOS apps sign in through a sheet. |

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
in `apps/learner/src/lib/above-keyboard.ts` ([0210](../decisions/0210-sign-in-keyboard.md)). It also fits the issue editor (0462). It reads layout on
focus and viewport changes, never the entered value. It leaves pinch zoom and native AutoFill alone. With no API,
keep ordinary form scrolling. No additional requests.

R228 in `tests/browser/sign-in.spec.ts` failed before the change and passed after it with simulated keyboard
geometry in Playwright 1.66.0 on macOS 15.7.3, Chromium 160.0.8195.19 and WebKit 27.2. With a 390 by 844 pt
screen, a 58 pt top inset and a keyboard starting at 518 pt, the email field's bottom moved from 517 to 356 pt.
The toolbar started at 462 pt. The keyboard and insets were simulated. Check the actual toolbar and AutoFill in
Safari and the installed app at release review and after iOS changes. Remove the adjustment when normal browser
scrolling reliably exposes the full field above the toolbar at all supported sizes.

On 19 December, the same maintainer checked the email-to-code transition
(0304) on both engines at 390 by 844 pt. With a simulated keyboard closing,
the largest horizontal scroll of the screen stack went from 228 to 0 pt in
WebKit and stayed at 0 in Chromium. The visible boxes no longer moved down
160 pt. They stayed still from the first frame with Reduce Motion too. In
one local run the longest frame callback interval while closing was 22 ms
in WebKit and 17 ms in Chromium. These are diagnostics, not proof of the
99% display target. Physical Android, iOS, power saving and installed mode
still need a device check. Keep the same fallback and retirement rule.

On 19 December 2026 the same two engines reproduced R311 and R312. The
row moved 93 pt at 320 by 640 and 79 to 80 pt at 360 by 780 when a simulated
keyboard closed. With 0307 it stayed still in both. The address survived
Back and the email button still fit in R228. Keep the fallback and device
checks above. Review this choice if code entry stops submitting automatically.

## Admin totals on Cloudflare, 18 December 2026

The Worker maintainer owns `worker/src/usage/admin-analytics.ts` and migration 0014
([0237](../decisions/0237-admin-analytics.md)). Adopted and checked locally on
18 December with Wrangler 4.173.1, Node 24.7.0 and macOS 15.7.3. No browser
or installed learner dependency. See [measurements](../operations/scale.md#154-admin-totals-step-b)
and [Cloudflare sampling](https://developers.cloudflare.com/analytics/analytics-engine/sampling/).

Overview fell from 2,002 D1 reads to 3 with a verified snapshot and 4 with
fallback. The first usage upload costs extra writes. Only Admin can request a
report. No identity, fault or answer enters the dataset. No work runs on
the learner device. `admin-analytics.test.mjs` compares both paths with the
old report. `usage.spec.ts` checks accessible buttons and the unchanged count.

Before each release and on changes to sampling, SQL, retention or limits,
verify the source header and exact counts on staging. Live latency and
ingestion remain unverified. Keep the compact fallback if the credential is
absent or verification fails. Retire the external read if it cannot provide
complete results reliably or no longer reduces work at the measured load.

## Workers Cache, 18 December 2026

0238, Wrangler 4.173.1, compatibility date 2026-12-10. The release owner
checks [cache configuration](https://developers.cloudflare.com/workers/cache/configuration/)
at each release. See the Worker boundary in index.ts, http.test.ts and
check:headers. A public hit skips the former one R2 read. No live timing
yet. Recheck cold and warm files, conditional requests and private bypasses
on staging. Disable caching if hits fail, mutable responses are shared or
ordinary journeys slow down.

## Private recording cache, 18 December 2026

0239, Wrangler 4.173.1, compatibility date 2026-12-10. The release owner
rechecks the [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
and objects.test.ts. A warm full clip took zero R2 reads locally in the
cache fixture, down from one. Check real timing and failure rates on each
domain at release. Use direct R2 reads if edge storage is unavailable.
Remove this cache if privacy or ordinary clip timings worsen.

## Scroll areas and the still copy, 22 December 2026

Added and adopted 22 December 2026 with [decision 0560](../decisions/0560-scroll-areas-keep-their-own-layer.md). Owner:
whoever changes `.scroll` in `apps/learner/src/styles/base.css`, the Library's list or `lib/study/card-turn.ts`; the
release reviewer checks both on a physical iPhone before the next release that touches a scroll area.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `will-change: transform` on `.scroll` (`styles/base.css`) and on the Library's scroll area (`screens/Library.svelte`): in Playwright's WebKit on Linux, which draws in software, a scrolled frame repainted the whole surface and its shadow. | Playwright 1.66.1, WebKit 27.2 (revision 2388), four cores, 22 December 2026. Library scrolled by script, 100 px a frame, 9 runs of 70 frames: 70 ms a frame (median), none on time, to 17 ms and 99.4%. Settings: 83 ms to 19 ms. Chromium at 4x: 98.6% to 99.4%. `layout.spec.ts` › every scroll area keeps its own layer. Not yet checked on a real iPhone, in Safari or from the Home Screen, nor the memory of one more layer; modern iOS may already give a scroll area its own. Fallback: the property does nothing where it is not needed. Retire it when the frame report shows no gap without it, or if a phone shows memory pressure. |
| `data-still` on the card's copy (`lib/study/card-turn.ts` `cover`) and the check in `watchWords` (`packages/shared/src/fit-text.ts`): the word fitter measured a copy that already showed fitted text. | Chromium at 4x, 22 December 2026: the callback on release took 9 to 17 ms and now none; frames over 33 ms in 20 warm releases 16 to 13, worst 67 to 50 ms. `gestures.spec.ts` › the still copy of a card that leaves is not measured again. Fallback: without the mark the copy is measured as before. Retire it if the copy goes. |

The frame report ends with two rows measured on a page with nothing of Fluent in it, the runner's floor. They are read
with the app's rows, in [the protocol](performance-protocol.md#the-runners-floor).

## Edge copy of the learner page

Added and adopted 19 December 2026 with [decision 0306](../decisions/0306-learner-page-at-the-edge.md). Owner:
whoever changes `worker/src/release/learner-page.ts`; the release reviewer checks it on staging before each release.

| Change and reason | Evidence, fallback and removal |
| --- | --- |
| `worker/src/release/learner-page.ts` serves the page through the `LearnerPage` entrypoint so Workers Cache (Wrangler 4.173.1, compatibility date 2026-12-10) keeps one copy per variant, tagged `learner-page` and purged by `ctx.cache.purge()` at each commit. Cloudflare docs read 19 December 2026: the key is entrypoint, path, query and Worker version; host and headers are not in it. | `worker/src/release/learner-page.test.ts` runs a stand-in cache with the same key and tag rules, including the purge race. Wrangler does not emulate Workers Cache, so the hit rate and purge timing are unverified until staging: request `/` twice and expect the second `X-Fluent-Publication` from the edge without a D1 read in `wrangler tail`. Fallback: a runtime without `ctx.cache` stores nothing. Remove the entrypoint if Workers Cache gains host and header keys or if purges prove unreliable. |
