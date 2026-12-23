# What Fluent tests

On 21 December 2026 each project listed **708 cases in 28 files**.
Of those, 30 carry `@smoke`. Light runs those and R207, a file restored
on a second phone, for 31 per browser. Full runs four parts per browser
and a separate update rehearsal for each listed production generation.
Only a run report establishes which cases actually passed. A pull request runs
the smoke cases and every case of the areas it touches, from the map in
[`areas.json`](../../tools/quality/areas.json) ([0511](../decisions/0511-journeys-of-the-area.md)).
A change to the frame of the app or to a style every screen shares runs them all
([0586](../decisions/0586-the-frame-runs-every-journey.md)).

The [contract](../product/contract.md) says which of them prove each promise to a learner or an administrator
([0514](../decisions/0514-the-contract.md)). Full fails when a promise did not pass in both browsers.

The journeys run on a fixed catalog. Those tagged `@catalog` also run on the published one
([0512](../decisions/0512-fixed-test-catalog.md)).

List the selection without starting a Worker or a browser. The paths are
relative to `tests/browser`.

```bash
npm run test:browser -- --list --project=chrome
npm run test:browser -- --list --project=safari
npm run test:light -- --list
```

The [17 December reference run](https://github.com/jfbaro/fluent/actions/runs/50171691769)
on `a2abcd9` passed 462 Chrome and 448 Safari journeys. The Safari table
below explains the 14 skips in that earlier run.

The [type sweep](../../tests/browser/typography.spec.ts) visits every learner route
in the four languages at 320 pt with normal and triple text. R176 checks
every distinct catalog and interface word. R329 covers the form labels.

At 320 pt, R184 checks changes to system type. R262 also loads the bundled
Inter font to check the account explanation at triple size. R263 checks
whole words when the measured width rounds down at double text size.
R264 selects the longest review interval at 320 pt and checks both weights.
R281 checks alignment, the width of switch notes and the accessible explanation when Keep private changes.
R282 compares the edges, heading styles and line spacing on six Settings screens.
R283 checks the gap after the focused expression field at normal and double size.
R291 checks the first Library layout before height measurements. R105 also checks the
rows after scrolling and returning from an expression.
The typography unit test checks new learner components for local changes to shared type.

## Account security

R484 checks the individual staging steps on a successful job. Missing, repeated,
incomplete or skipped evidence blocks production. See [0486](../decisions/0486-check-staging-steps.md)
and [0513](../decisions/0513-verify-the-code-verify-staging.md).

[0245](../decisions/0245-account-security-tests.md) extends the unit job on pull requests and Full.
Run `npm test -- tools/quality/permission-contracts.test.mjs tools/quality/progress-sync-server.test.mjs`.
Two learners can use the same submission ID and sync cursor without sharing data.
Checks cover Admin reads and writes, the sign-in method, revocation, invalid sessions,
the last code attempt, concurrent confirmations, rate limits and malformed bodies.
The fixtures use local SQLite. No live account, code delivery or firewall is involved.

`npm test -- tools/quality/staging` checks the restricted staging reads with
synthetic responses, the ZAP and Nuclei controls, High findings, missing
evidence and report privacy. Both Verify staging and Weekly security require the same
authenticated evidence on main. See [0432](../decisions/0432-weekly-security.md).
The Mac checks both profiles before dispatch. Tests cover a single signed-out role,
wrong accounts, stale evidence, private data and a changed release. See [0488](../decisions/0488-staging-browser-checks.md).
R490 checks separate setup for each hosted role. The permission tests simulate
53 weeks of reads with unchanged sessions, local sign-out, revocation and expiry
([0489](../decisions/0489-weekly-staging-sessions.md)).
The access tests read the [route table](../architecture/worker-routes.md),
check literal router paths and Admin sections, and exercise applicable
origin, session, publisher and role boundaries locally. Keep nested dispatch
and new methods in the table and add their specific permission tests.
Generated sequences also check that two accounts can reuse batch IDs
without sharing a private note. Weekly security uses the run number as seed.

## Many learners at once

[0263](../decisions/0263-crowd-test.md) adds `npm run test:crowd -- 50` (also
`200`, `1k` and `3k`). Run it before a change to progress, sign-in or the
scheduled jobs. Learners on one to three phones run the app's own progress
code against a local Worker while the cleanup and copy jobs run, learner
stores, the object that adds up statistics and the whole Worker restart, new people sign up in a burst through a
stand-in Resend and everyone comes back online at once. Every phone, a fresh
phone per account, each account's store, the usage totals and the old D1
rows are then checked exactly. Reports are in
[`docs/quality/load-tests/`](../quality/load-tests/crowd-1k.md). It does not
run in CI and never reaches a site. Real phones, Cloudflare's own latency and
a real inbox stay outside it.

## Learners in every state

[0490](../decisions/0490-learners-in-every-state.md) follows people instead of features. `learners.spec.ts` takes someone who
has never seen Fluent from the welcome to the end of a first round with nothing answered for them, then opens every
main screen, online and offline, for each learner named in [`learners.ts`](../../tests/support/learners.ts): just signed
in, in the middle of a round, finished today, with their own expressions, with a month of history, back after a month
away, with every card met or hidden, and with answers given offline. `random-days.spec.ts` draws days nobody planned
and checks the saved study after every step, then on a new phone. Run it for longer on the Mac:

```bash
FLUENT_WALK_MINUTES=120 npm run test:browser -- tests/browser/random-days.spec.ts --project=chrome
```

## Rules checked on generated cases

[0380](../decisions/0380-property-tests.md) adds property tests in
`tests/properties/`. Each states one rule of a decision and checks it on
cases fast-check generates: progress sync between phones with lost requests,
wrong clocks, restores and checkpoints; a day of study in 12 time zones; a
Listen pass; text display; byte ranges, library packs and the download
window; the production gate and the release manifest; invitations. `npm test`
runs them from a fixed seed in about 6 seconds. `npm run test:soak` runs them
for 48 hours with a new seed each round and writes every failure, its
smallest case and its replay command to `build/soak/summary.md`. It runs on
one machine only and never reaches a site. They found R390, R391, R392
and R570 (see the decisions 0380, 0381 and 0574).

## Checks that depend on several parts of the app

In `usage.spec.ts`, opening a large learner list and asking for the next page
keeps the count for the whole period (0237). `tools/quality/admin-analytics.test.mjs`
compares the old and new reports at 7, 30 and 90 days. It covers a partial
cleanup at upgrade, duplicate and corrected uploads, missing or sampled
parts, an update during publication, role changes and a UTC day boundary.

`tools/quality/usage-in-stores.test.mjs` moves daily statistics from D1 to each learner's store (0570): a day the old
cleanup had closed, an account with more reports than one request copies, a phone two accounts share, the limit of 48
uploads, a deleted account and D1 brought back to an earlier moment. The property test `usage-totals.test.ts` writes the
stories in between, with the older Worker still running, and compares every total with counting each report one by one.
`daily-queries.test.mjs` plays a learner's day and counts how often each step waits for D1 (0571).
`reminders.test.mjs` covers hundreds due at once, two runs together and one cut short (0572).

Which address a site answers at, and the parity rule for it, are in `tools/release/domain.test.mjs`
and `parity.test.mjs` (0500).
In `audio.spec.ts`, a 200-card forecast survives an offline restart, a recording
at position 200 plays offline and the daily plan keeps its original size (0226).
The background recording check uses the standard audio fixtures like R172.
The explicit download test holds back two recordings, pauses and reloads,
then checks that resuming fetches each recording only once (0303).
R436 to R442 check taps through translation, Undo, leaving Study, a changing
voice list, an evicted recording, a late cancellation and retrying at triple text.
The speech stand-in records which voice receives each line. The recording
tests play real fixture audio in the browser.

The provider shortcuts and staging link experiment have been retired. R135 in `sign-in.spec.ts` covers the same code form on five domains (0221).
Since 0492, `sign-in.spec.ts` also proves who gets the Android mail app button (Gmail, Outlook, Yahoo Mail, Proton Mail on Android) and that an iPhone, iCloud and other domains get none; opening the app needs a real phone.

In `data.spec.ts`, R236 opens an installed library with the old `mine` store offline. It checks
the first card, the saved rating, the private expression and note, and the empty submission outbox.

The [phone matrix](../../tests/browser/phone-matrix.spec.ts) covers 120 offline
learner tab visits per browser across four languages, both appearances and
320, 390 and 440 pt. It checks 44 pt learner tabs. Admin covers eight sections
at those widths in Day and Night, 48 combinations at each of two text sizes.
R144 covers loss of connectivity in Admin.

The catalog detail keeps Copy ID visible after a second font measurement
(R241). A Settings row reached before the first frame keeps focus (R242).
R428 opens Account offline with the Settings code absent from Study’s first load.

## Learner

| Area | Files and what they cover | Boundary or gap |
| --- | --- | --- |
| First visit | first-open, home-screen. Welcome, installed or tab, iOS versions, Android welcome with an early, late or absent install prompt, embedded browsers, Samsung Internet and Firefox menus, refusal, reminders, permission, first card at once and gesture demonstration | Actual Home Screen relaunch, prompts and notifications need a device |
| Identity | sign-in, google-sign-in, passkeys. New and returning, paused, invite, caps, human check, email, paste, verify, resend, failure, return link, Google callback, collection from a separate browser view (R464), cancellation and recovery | Local mail and identity provider substitutes. No real inbox or Google consent |
| Navigation | navigation, gestures. Tabs, history, deep links, back, edge swipe, swipe assignments, scroll, thresholds, motion, dots, keyboard and undo | Android vibration and genuine touch input have platform limits |
| Study | study. Front and back, meaning, usage and translation, ratings, hide, restore, schedule, topics, plan, counts, extra rounds, review order, rollover and undo | Long histories also covered by scheduler and progress tests. Real touch needs a phone |
| Library | library, share. Search and filters, Mine, details, offline language changes and emphasis, hidden cards, Undo across tabs and accounts, add, edit, draft, notes, matching, sharing, editor consent and submissions | Check private fields separately at the Worker boundary |
| Progress | progress. Counts, periods, charts, clock changes, return after midnight or a month away, estimates, difficult cards, drill down, return, large text with history and the whole report in both themes | Switching zones with the report open needs Chrome (R455). Both engines cover the spring and autumn clock changes and offline navigation in both themes at all three widths |
| Listening | listen, audio. Check pause, reopen, resume with just the missing files and the completion announcement (R364). One buffer snapshot per trace entry. Locked and ready lists, French fallback, playback, thinking time, speed, pause, queue, navigation, shuffle, restart, resume, media controls, audio ranges, cache, downloads and reconnect | R54 holds two requests on a local server in both browsers. Check actual lock screen and headphones by hand |
| Settings | settings, support, link-preview. Language, appearance, explanations, voice, downloads, plan, topics, swipes, reminders, listening, account, avatar, privacy, About and its update result (R373, R374), private issue editor, Pix, support and sharing metadata | External links and payment destinations are not real transactions |
| Progress and backup | account-progress, data. Save now, automatic save, sharing off, reconnect, two devices, live updates to Progress, restore, merge, invalid file, privacy, sign out, first offline setup and an account that starts as new (0402) | Light adds the file round trip (R207) to the account sync smoke check |
| Updates | updates. Check a new manifest even after a previous run (R375). Keep the local Worker running during assembly (R300), keep Listen available offline (R290, R295), download only changes, interruptions, rollback, old worker, refused release, retry, out of space, activation on navigation and rescue | Light exercises one update. Full also starts from each production base in both browsers |
| Usage and failures | usage. Private issue messages with sharing off, anonymous taps, offline restarts, consent, daily counters, upload, faults, return from background and Admin visibility | Real page termination remains a Chrome control |
| Cross-cutting | layout, typography, accessibility. Four languages, small phones, text size, whole words, tap areas, keyboard, focus, motion, contrast, axe and sheets | Axe samples Day at 320 and 390, Night at 390. The phone matrix supplements axe with layout checks |

R306 checks the first frame with Reduce Motion. R305 tracks both forms while the email keyboard closes and checks that Back keeps the address. R311 and R312 cover short and narrow phones with a disabled submit button.
R303 and R412 check that real overflow scrolls but spare padding gives way to the drag.
R469 drags in all four directions after holding a card button. R470 checks a diagonal return, interruption,
keyboard use and a fresh tap. Chromium sends touch input for R469 and WebKit exercises the pointer path.
R413 keeps the expression and audio inside a 320 pt card as text grows and returns to normal.
R443 and R445 keep the daily count and the round total clear of Undo.
R448, R449 and R465 keep the next round button in view when the heading and date wrap on a short phone.
R444 checks the spoken language of an English usage note in Library.
R411 holds a slide open after the offline write. Only one set of controls is accessible. Chrome also checks
native touch travel, cancellation and the change to Reduce Motion. Both engines check taps and resizing.
R301 and R302 check that Translate stays under the finger on a long example and clear of the fade at double size.
R176 checks every catalog word across the source and all translations, plus the four dictionaries.
R240 covers the narrowest phone at double type with long examples in every language.
R467 checks the origin of requests while reporting an issue. The editor stays on Fluent and the draft stays
on the phone until the learner sends it, even when the link to Settings mentions another site.
R468 checks that the report chevron is centred beside the label and its private recipient in all four languages.

## Admin

The remaining files are `admin` (37), `admin-phone` (13), `admin-passkeys` (7), `invitations` (12)
and `phone-matrix` (10). Some also cover the learner. Count each file once.

Admin is online and in English. Learner language and appearance settings do not translate it. The Admin, usage, invitation and accessibility cases cover these flows. R243 checks Sign out in a short desktop window. R244 checks English Health labels with a Brazilian browser. Test the real Admin layout in both browser colour schemes and at phone widths, as well as the existing desktop checks. Offline, check that stale figures are not presented as live confirmations.
The Admin phone cases check system text, tab resizing, seat holders and submission decisions at 320 pt and double type (R246 to R249).
They also check pending codes, accounts, release controls, the last Health column, the 90-day chart,
search instructions and the last upload time (R250 to R255), anonymous and detailed issue attempts, private messages after a lost receipt and empty release history.
The phone matrix now checks all eight Admin sections at 100% and 200% in Day and Night at each width, and `admin-passkeys` does the same for Your passkeys.
`admin-passkeys` covers a passkey for Admin from the first one to the way back by Google (0535). Its server rules, with the emergency window and forged answers, are in `tools/quality/admin-passkeys.test.mjs`.
The Admin accessibility scan includes Health. R466 checks that the two lists in Health keep their latest 100 entries independently, use the time index and group anonymous taps by day.
R457 to R463 check an offline or unconfirmed Sign out, an unanswered
session check, retry by keyboard at triple text and replies and addresses
left behind when a session ends. The Admin unit tests check that changing
sections keeps pending changes and that invitation messages stay available
in four languages regardless of the document language.

| Section | Actions to keep covered |
| --- | --- |
| Sign-in and navigation | Google, temporary email access, refusal for a learner, sign out, history, tab titles, focus and narrow screens |
| Overview | Open, By invitation and Paused, daily cap, code activity and protection |
| Usage | Date ranges, learner counts, activity, aggregate counters, repeated generation labels (R245) and empty states |
| Health | Faults, errors, health and operational indicators without exposing progress |
| People | Search, filters, long addresses, invite, block, unblock, role change, confirmation and cancellation |
| Submissions | List and inspect shared expressions, review decisions, failure recovery and private notes excluded |
| Invitations | Phone default, three reversible modes, zero start, forward grants, email and Google, offline digits and QR, code-specific cancellation, paused and open lists, seat limits, one notice, capacity changes and revocation (`invitations.spec.ts` and `invitations.test.mjs`) |
| Catalog | Search, detail, full ID, recording coverage, keyboard and back |
| Releases | History, republish locally, simulated promotion, missing conditions, confirmation and status. Never click a live promotion during a test |

## Which cases need Chrome

The first three rows once ran only in Chrome and now run in both engines. The rest are the only skips left: eight
`test.skip` lines, each with what Chrome alone can do and the day it was checked ([0515](../decisions/0515-prune-and-renumber.md)).
Any other skip fails `tools/quality/skipped-tests.test.mjs`. A missing recording or lock screen control fails the
journey instead of hiding it.

| Cases | Original dependency | Coverage decision |
| --- | --- | --- |
| 5 in data | Intercept the service worker's initial content download for four offline languages and the Night recovery link | Confirm control without a saved release, go offline and reload in both engines |
| 2 in updates | Lose the recording index (R51) or refuse a release | Interrupt the request on a temporary loopback HTTP server in both engines |
| 1 in audio | Hold two recording requests during Download library (R54) | Hold them on that server and observe concurrent clients |
| 1 in updates | Override origin quota (R110) | Chrome DevTools only. Test real storage pressure on iPhone |
| 4 in study | Drive real low-level touch sequences | Chrome DevTools only. Synthetic DOM gestures cannot prove native scrolling |
| 1 in usage | Force page termination | Chrome DevTools only. Closing a tab does not simulate termination |
| 1 in gestures | Android vibration and system back | Keep the Android case on Chrome. iOS edge back has its own journey |
| 1 in progress | Fly between time zones with the same report open (R455) | Chrome DevTools can change the zone of an open page. Check a flight on iPhone |

See [Playwright service worker routing](https://playwright.dev/docs/service-workers). All new fault fixtures must be loopback-only. Never substitute a pass for an unavailable capability.

## Release evidence and gaps

- Lighthouse checks scores and timings against `tools/quality/budgets.json`. Each signed-in sample reopens Chrome with the same profile and verifies the worker served the requested screen (R427, 0454). Quality also checks compressed size, PWA installability, headers and a local site check. A fresh Chromium profile must confirm that the active worker at `/sw.js` controls the page with root scope (R313, 0309). Frame pacing and long sync are reports. A simulator cannot establish phone performance.
- Pull requests run dependency, signature, history, code and workflow checks.
  Full adds CodeQL, OSV and licence checks. The restricted
  [staging check](deploy.md#security-scope-and-cloudflare-waf) runs on its own
  after the staging deploy, for the generation it names.
- The [action budgets](../../tools/quality/action-budgets.json) cover 21 actions
  with synthetic accounts. They limit D1 rows, object operations, requests
  and local CPU. Compare Overview, People and Usage at the same population.
- The [base list](../../tools/release/upgrade-bases.json) covers generations 3
  through 9. Full exercises interrupted updates, offline recovery and preserved
  history. The newest listed base also exercises rollback.
- CI keeps the first browser failure. Retries are disabled, including for the
  old build setup. Keep the trace, test, platform, commit and first error
  (R54, R215, R220). A partial or retried run cannot authorise publication.
- Verify VoiceOver, TalkBack, haptics, storage eviction, hardware keyboards
  and interrupted installs on real phones.

Account progress (0234) also starts with an old D1 save and no surviving phone in
both engines. The isolated SQLite tests stop the copy between pages, interrupt a
checkpoint transaction, retry from two phones and exercise the 30-day boundary.
