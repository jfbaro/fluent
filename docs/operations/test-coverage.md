# What Fluent tests

Audit of main `a2abcd9` on 17 December 2026. [The reference run](https://github.com/jfbaro/fluent/actions/runs/50171691769) passed 462 Chrome journeys and 448 Safari journeys. Fourteen were skipped in Safari. The 25 smoke journeys in each browser are a subset. Run `npm run test:browser -- --list --project=chrome` to list each case and its source line without launching a browser. The files below live in `tests/browser` and end in `.spec.ts`. Counts describe the audit, before the additions in this batch.

## Account security

[0245](../decisions/0245-account-security-tests.md) extends the unit job on pull requests and Full.
Run `npm test -- tools/quality/permission-contracts.test.mjs tools/quality/progress-sync-server.test.mjs`.
Two learners can use the same submission ID and sync cursor without sharing data.
Checks cover Admin reads and writes, the sign-in method, revocation, invalid sessions,
the last code attempt, concurrent confirmations, rate limits and malformed bodies.
The fixtures use local SQLite. No live account, code delivery or firewall is involved.

`npm test -- tools/quality/staging` checks the restricted staging reads with
synthetic responses, the ZAP and Nuclei controls, High findings, missing
evidence and report privacy. Only manual Full runs this check against staging.
Check its summary for the generation or a skip.

## Changes to validate together

In `usage.spec.ts`, opening a large learner list and asking for the next page
keeps the count for the whole period (0237). `tools/quality/admin-analytics.test.mjs`
compares the old and new reports at 7, 30 and 90 days. It covers a partial
cleanup at upgrade, duplicate and corrected uploads, missing or sampled
parts, an update during publication, role changes and a UTC day boundary.

The old address offers a move after the first screen (0225, `link-preview.spec.ts`).
In `audio.spec.ts`, a 200-card forecast survives an offline restart, a recording
at position 200 plays offline and the daily plan keeps its original size (0226).
The background recording check uses the standard audio fixtures like R172.


The provider shortcuts and staging link experiment have been retired. R135 in `sign-in.spec.ts` covers the same code form on five domains (0221).

In `data.spec.ts`, R236 opens an installed library with the old `mine` store offline. It checks
the first card, the saved rating, the private expression and note, and the empty submission outbox.

The proposed Light selection lists 26 journeys per browser. It includes a second phone restoring a backup file, alongside the 25 smoke journeys. For a case-by-case list, run `npm run test:light -- --list` after `npm ci`. Discovery works before local setup (R226).

The proposed browser suite lists 472 in each engine across 23 files. Expect 472 in Chrome and 466 in Safari with the standard recordings and Media Session support. Inspect any other skip, including a missing recording or browser feature. These are selected cases, not measured passes.

- [Phone matrix](https://github.com/jfbaro/fluent/pull/181) adds 10 tests per browser. In each engine it checks 120 offline learner tab visits (English, Brazilian Portuguese, Spanish and French, Day and Night, 320, 390 and 440 pt) and 42 online Admin section visits. Check language, appearance, navigation, overflow and 44 pt learner tabs. R144 covers the online-only Admin losing connectivity.
- [Safari coverage](https://github.com/jfbaro/fluent/pull/180) restores eight cases in WebKit. The table below lists the remaining six by capability.
- [Costs](https://github.com/jfbaro/fluent/pull/183) add 20 measured actions with synthetic data. Review the per-action report, especially the reads across users in Overview, People and Usage. CPU is a local estimate.
- [Licences](https://github.com/jfbaro/fluent/pull/182), [local access checks](https://github.com/jfbaro/fluent/pull/184) and [repository security](https://github.com/jfbaro/fluent/pull/185) cover separate risks. Full separately reports passive checks of the deployed staging generation or an explicit skip. See the [release guide](deploy.md#security-scope-and-cloudflare-waf).
- [Full](https://github.com/jfbaro/fluent/pull/186) and [publication](https://github.com/jfbaro/fluent/pull/187) address malformed workflow references (R224), missing parts, mixed runs and direct remote publication without proof (R225).

The catalog detail keeps Copy ID visible after a second font measurement
(R241). A Settings row reached before the first frame keeps focus (R242).

## Learner

| Area | Journeys and evidence at the audit | Boundary or gap |
| --- | --- | --- |
| First visit | first-open (8), home-screen (32). Welcome, installed or tab, iOS versions, Android, embedded browsers, install, refusal, reminders, permission, Your way, first card and tips | Actual Home Screen relaunch, prompts and notifications need a device |
| Identity | sign-in (44), google-sign-in (15). New and returning, paused, invite, caps, human check, email, paste, verify, resend, failure, return link, Google callback, cancellation and recovery | Local mail and identity provider substitutes. No real inbox or Google consent |
| Navigation | navigation (11), gestures (36). Tabs, history, deep links, back, edge swipe, swipe assignments, scroll, thresholds, motion, dots, keyboard and undo | Android vibration and genuine touch input have platform limits |
| Study | study (73). Front and back, meaning and translation, ratings, hide, restore, schedule, topics, plan, counts, extra rounds, review order, rollover and undo | Long histories also covered by scheduler and progress tests. Real touch needs a phone |
| Library | library (21), share (7). Search and filters, Mine, details, hidden cards, add, edit, draft, notes, matching, sharing, editor consent and submissions | Check private fields separately at the Worker boundary |
| Progress | progress (11). Counts, time periods, charts, estimates, difficult cards, drill down and return | Need a common offline navigation check in both themes at both width limits |
| Listening | listen (37), audio (11). Locked and ready lists, French fallback, playback, thinking time, speed, pause, queue, navigation, shuffle, restart, resume, media controls, audio ranges, cache, downloads and reconnect | Two simultaneous requests for a clip were only exercised in Chrome. Check actual lock screen and headphones by hand |
| Settings | settings (27), support (3), link-preview (3). Language, appearance, explanations, voice, downloads, plan, topics, swipes, reminders, listening, account, avatar, privacy, About, issue link, Pix, support and sharing metadata | External links and payment destinations are not real transactions |
| Progress and backup | account-progress (10), data (12). Save now, automatic save, sharing off, reconnect, two devices, restore, merge, invalid file, privacy, sign out and first offline setup | Smoke covered account sync but omitted the backup file round trip. Add R207 to Light |
| Updates | updates (11). Download only changes, interruptions, rollback, old worker, refused release, retry, out of space, activation on navigation and rescue | Light exercises one update. Full also starts from each production base in both browsers |
| Usage and failures | usage (14). Issue attempts after an offline restart and with sharing off, consent, daily counters, upload, faults, return from background and Admin visibility | Real page termination remains a Chrome control |
| Cross-cutting | layout (45), accessibility (9). Four languages, small phones, text size, whole words, tap areas, keyboard, focus, motion, contrast, axe and sheets | Axe samples Day at 320 and 390, Night at 390. It did not cross every language with both themes and 320, 390 and 440 pt |

R176 checks every catalog word across the source and all translations, plus the four dictionaries.
R240 covers the narrowest phone at double type with long examples in every language.

## Admin

Admin is online and in English. Learner language and appearance settings do not translate it. The Admin, usage, invitation and accessibility cases cover these flows. R243 checks Sign out in a short desktop window. R244 checks English Health labels with a Brazilian browser. Test the real Admin layout in both browser colour schemes and at phone widths, as well as the existing desktop checks. Offline, check that stale figures are not presented as live confirmations.
The Admin phone cases check system text, tab resizing, seat holders and submission decisions at 320 pt and double type (R246 to R249).
They also check pending codes, accounts, release controls, the last Health column, the 90-day chart,
search instructions and the last upload time (R250 to R255), anonymous and detailed issue attempts and empty release history.
The phone matrix now checks all eight Admin sections at 100% and 200% in Day and Night at each width.
The Admin accessibility scan includes Health.

| Section | Actions to keep covered |
| --- | --- |
| Sign-in and navigation | Google, temporary email access, refusal for a learner, sign out, history, tab titles, focus and narrow screens |
| Overview | Pause or resume sign-ups, confirm or cancel, daily cap, code activity and protection |
| Usage | Date ranges, learner counts, activity, aggregate counters, repeated generation labels (R245) and empty states |
| Health | Faults, errors, health and operational indicators without exposing progress |
| People | Search, filters, long addresses, invite, block, unblock, role change, confirmation and cancellation |
| Submissions | List and inspect shared expressions, review decisions, failure recovery and private notes excluded |
| Invitations | Phone default, three reversible modes, zero start, forward grants, email and Google, offline digits and QR, cancellation, seat limits, one notice, capacity changes and revocation (`invitations.spec.ts` and `invitations.test.mjs`) |
| Catalog | Search, detail, full ID, recording coverage, keyboard and back |
| Releases | History, republish locally, simulated promotion, missing conditions, confirmation and status. Never click a live promotion during a test |

## Why Safari skipped 14

| Cases | Original dependency | Coverage decision |
| --- | --- | --- |
| 5 in data | Intercept the service worker's initial content download for four offline languages and the Night recovery link | The first download waits for sign-in (0113), so the old interception never ran. Confirm the worker controls the page without a saved release, go offline and reload in both engines |
| 2 in updates | Lose the recording index (R51) or refuse a release | Interrupt the request on a temporary loopback HTTP server in both engines |
| 1 in audio | Hold two recording requests during Download library (R54) | Hold them on that server and observe concurrent clients |
| 1 in updates | Override origin quota (R110) | Chrome DevTools only. Test real storage pressure on iPhone |
| 3 in study | Drive real low-level touch sequences | Chrome DevTools only. Synthetic DOM gestures cannot prove native scrolling |
| 1 in usage | Force page termination | Chrome DevTools only. Closing a tab does not simulate termination |
| 1 in gestures | Android vibration and system back | Keep the Android case on Chrome. iOS edge back has its own journey |

See [Playwright service worker routing](https://playwright.dev/docs/service-workers). All new fault fixtures must be loopback-only. Never substitute a pass for an unavailable capability.

## Release evidence and gaps

- Lighthouse already gates scores and timings in `tools/quality/budgets.json`. Quality also checks compressed size, PWA installability, headers and a local site check. Frame pacing and long sync are reports. A simulator cannot establish phone performance.
- Security already checks dependency advisories and signatures, secrets across history, Semgrep and workflow lint. Add CodeQL, OSV, defensive local isolation tests and a licence inventory of every lockfile package including optional platforms. Keep live testing separate. No active staging scan is proved by these tests.
- Existing R2 assertions and query counts missed the cost of a single table scan. Record per-action rows, object operations, requests and local CPU with explicit ceilings. Never collect learner data for this.
- The reference run rehearsed generations 3 through 9 in both browsers. Use the live list in `tools/release/upgrade-bases.json`, including interrupted downloads, rollback and offline history. A smoke pass or selected parts cannot qualify.
- CI retried browser failures once. Old setup retried twice because generation 4 can stall (R54). Keep first failures, browser, test, trace and reason. A failed custom swipe in batch 6 used a scrollable random answer (R220). A stale update log and a reused build obscured an earlier failure (R215). Both have deterministic fixtures now.
- The new matrix exercises the five tabs offline for each language, width and appearance. This supplements the detailed functional tests. It does not multiply all 462 journeys by every visual combination. Verify VoiceOver, TalkBack, haptics, storage eviction, hardware keyboards and interrupted installs on devices.

Use [decision 0198](../decisions/0198-light-and-full.md) for the two tiers. The next consolidation run must validate these changes together.

Account progress (0234) also starts with an old D1 save and no surviving phone in
both engines. The isolated SQLite tests stop the copy between pages, interrupt a
checkpoint transaction, retry from two phones and exercise the 30-day boundary.
