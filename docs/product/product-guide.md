# What Fluent does

**Product guide · 12 December 2026**

Fluent is an invitation-only study app for adults refining advanced English. It helps people remember useful expressions, idioms, phrasal verbs, collocations and specialist vocabulary in areas such as logistics, supply chain and operations. A learner works through one expression at a time. The app schedules each next encounter from that person's recall history.

The learner experience is designed for installed iPhone and Android use. The editor has a separate, role-protected workspace for phone and desktop. The existing code still includes a responsive desktop learner layout. The latest design work focuses on the phone.

## A review from start to finish

1. **Open Fluent.** On first use, an invited learner requests a six-digit email code and signs in online. Download a small starter set of approved material. A returning authorized profile opens the current card from local storage, even offline.
2. **Try to recall the expression.** Show the English phrase, a small daily count and any approved pronunciation. Keep the definition, translation and example concealed. Study is home.
3. **Reveal the meaning.** Show the explanation and a natural English example. Offer translation and usage details on request. The expression, action area and navigation remain anchored. Long answers scroll within the frame. A fine lower boundary indicates more content.
4. **Respond once.** The learner swipes or chooses an equivalent action. Save the review, schedule, daily counts and the position in the queue in one local transaction. A failed write keeps the answer visible for retry. The next eligible card is already prepared.
5. **Correct a mistake.** Undo restores the preceding face, schedule and reporting state. Hiding also has Undo. The disabled state stays legible when nothing can be reversed.
6. **Finish naturally.** Distinguish a complete daily set, a wait for a real learning step and the end of the day. Give the true next time or remaining count when known. Never put a new action under the learner’s finger where a rating just appeared.

For example, the selected design shows **tried and true**. The learner first sees only the phrase and pronunciation. Reveal adds “Proven to be reliable and effective over time.” The example reads “It’s a tried and true method that still works today.” A learner who recalled it with effort swipes right. This illustrative expression does not imply that a shared recording or translation has been approved.

## Swipes and equivalent controls

| Direction | Learner intent | When available | Learning effect |
| --- | --- | --- | --- |
| ← Left | Effortless | After reveal | FSRS grade 4 |
| → Right | Recalled with effort | After reveal | FSRS grade 3 |
| ↑ Up | Really hard, practice again | After reveal | FSRS grade 1, Again |
| ↓ Down | Hide this card | Either face | Pause until restored, with no grade, lapse or review event |

Up uses grade 1. An additional grade 2 would change the agreed model. Use consistent outcome labels across Study, the action menu, the gesture guide, translations and Progress. The existing button says “Missed” and the swipe says “Practice again”. The later design uses “Really hard” for this same action.

**Down is reversible.** Ask by default. Identify the expression, explain that Library retains it and offer Cancel and Hide card. “Don’t ask me again” starts unchecked and applies only to future downward swipes for this local profile. Save the preference only after a successful hide. Escape, Back, Cancel and storage failure leave both the card and preference unchanged. Undo restores the expression without resetting the preference. Library can restore it later. Settings can re-enable the warning.

**Keep every action reachable.** The current UI has equal buttons, a swipe area and an action sheet. The selected visual concept uses a compact Review control. If ratings move inside it, all three outcomes must remain equally prominent, discoverable and accessible. Support Space to reveal, 1, 2 and 3 to rate in increasing recall order, and Z or Command/Control-Z to undo. Preserve native input, dialog and focus behavior. Ignore held keys, double taps, stale revisions and repeated pointer events. The existing protection ignores accidental pointer ratings for 200 ms after reveal.

**Motion conveys commitment.** Follow the finger, indicate just the intended action and return an ambiguous, reversed or interrupted drag to rest without recording it. Commit once on release and keep the surrounding frame stable. The current implementation reserves a reachable swipe area when the answer scrolls. Keep native scrolling, pinch zoom, OS edge navigation and play buttons usable. Respect reduced motion. The brief proposes a one-time dismissible guide with voluntary replay. Never leave a permanent compass of arrows around a card.

## Scheduling and the daily set

- A card represents one sense of an English headword. Changing the interface language, explanation language or accent preserves its identity and history. There is one scheduled direction, from English to the chosen explanation.
- Use the official FSRS implementation locally. The snapshot pins FSRS-6 through `ts-fsrs` 6.0.1. Defaults are ten new cards per day, 90% desired retention and a maximum interval of 365 days. The configured learning steps are one and ten minutes, with a ten-minute relearning step.
- Plan due cards first, followed by permitted new material in editorial priority order. The initial daily set is capped at 100 distinct cards. Excess backlog suppresses new cards. The count is a stable finish line. Repeated reviews add activity without increasing the number of distinct planned cards completed. Reconcile withdrawals, pauses and Undo.
- Let genuine due work continue after the planned set. Offer an explicit early review of imminent learning or relearning steps only. The current window is ten minutes. Record the actual time and exclude these early repetitions from scheduled retention.
- During a visit, return to the same valid face after browsing or capture. A cold start or a sufficiently long interruption returns to recall. The current background threshold is two minutes. Pause safely if the account or card revision changes.

## Library and capture

Search the English expression and selected meaning. Normalize case and accents. Prefer exact terms, then prefixes, substrings and meaning matches. Ignore leading “a”, “an” and “the” for sorting only. Details show the sense, English example, available translations, usage notes, readable source links, approved audio and review state. Browsing earns no review credit. Personal and hidden entries must remain easy to find.

Add is a neutral quick action. The English expression is the only required input. Suggest nearby matches while allowing a distinct meaning. Save locally first and offer Add details immediately. A term without a usable meaning stays out of scheduled recall until it can be studied.

Keep **Private**, **Queued** and **With editor** distinct. A queued submission is awaiting delivery. Show With editor only after acknowledgment. Explain the sharing choice before saving. A submission can carry the term, meaning, explanation language and explicitly shared editorial context plus delivery identifiers. Keep the separate private note on the device. Rejection or withdrawal leaves the personal entry available. A confirmed equivalent can link to an existing sense while preserving local learning history.

## Progress and settings

Progress describes memory and practice. The [calculation contract](../app/kit-v7/contracts/PROGRESS.md) defines the details.

- **Estimated knowledge** sums current FSRS recall probabilities over active, previously reviewed cards. Show the studied population. Show a 30-day change only for a compatible snapshot. An estimate is distinct from demonstrated mastery.
- **Scheduled recall** uses the first eligible due review per card and local study day. Recalled and Effortless count as successes. A subsequent learning repetition cannot erase an earlier failure. Exclude first encounters, learning repetitions, early reviews, browsing, hiding and undone reviews. Show the denominator, flag small samples below 20 and explain missing data.
- **Activity** counts valid reviews, unique expressions, new cards studied, practice days and active study time. Today, 7 days and 30 days govern the period measures. Present a readable table alongside charts. The empty view explains what will appear after study.
- **Settings** groups appearance, interface, explanations, pronunciation, learning, data and account. Browser preferences resolve independently for interface and explanations. Support English, Brazilian Portuguese, Spanish and French, with English fallback. Persist manual choices offline. Keep headwords and source examples in English.
- Offer system, light and dark appearance, larger text and localized palette names. Keep the new-card limit easy to reach. Retention and maximum intervals belong under advanced settings. Label the 36,500-day upper bound as finite. Base workload hints on real schedules or omit them.

## Audio, offline use and recovery

Use reviewed recordings. Offer US pronunciation and a distinct UK clip when approved. Preserve pitch at 1×, 0.75× and 0.5×. Playback is intentional and available offline once cached. Omit unavailable play actions. The chosen mockups show an expression player plus small meaning and example players after reveal. The code currently supports term and example clips. Meaning audio requires its own editorial and storage work, including an explicit language decision.

On an ordinary visit, prepare the current card and the next three eligible cards, prioritizing missing preferred pronunciations. Reuse verified audio bytes by hash. Optional full offline preparation should show actual remaining sizes, progress and a pause or recovery path. The existing bulk operation covers missing recordings for the local catalog. Verify the whole requested set before claiming it is fully available. A quota failure must leave cached study usable. Browser storage may be evicted.

The interface can show storage persistence, offline readiness and last backup. Let the learner save a portable checksummed JSON backup. The file contains readable personal material. Validate the account, format, scheduler and contents, preview counts, then merge transactionally. Current restore stops when histories diverge. Sign-out locks the local profile. Moving to another origin or device requires exporting and restoring a backup.

## What leaves the device

| Location | Data and responsibility |
| --- | --- |
| Account-scoped IndexedDB | FSRS memory, ratings, review history, daily plans, progress, local preferences, private captures and notes, pending submissions, cached catalog and recovery metadata |
| Browser Cache Storage | Verified app resources and approved immutable audio. Private API responses stay outside the app-shell cache. |
| Cloudflare CORE D1 | Accounts, sessions, OTP challenges, shared submissions, editorial records, publication revisions, catalog and language changes, audio metadata and administrative events |
| Cloudflare AUDIO D1 | Immutable MP3 bytes addressed by content hash |
| Learner-controlled file | Exported personal backup for recovery or migration |

**Learning history stays local.** Sync wording in the supplied design brief applies here to shared content changes and explicitly submitted editorial material. The app has no progress upload or server-side learner backup. The same sign-in on two devices does not synchronize their learning histories. Network requests for permitted services can still expose ordinary request metadata.

## Editing and publication

An authorized editor reviews candidate and submitted expressions, verifies sources and overlap, distinguishes aliases from separate senses, edits the English example and four language records, and explicitly publishes, links or rejects a submission. Shared publication requires review of all required locales. A submission or imported draft never publishes automatically.

Audio Studio queues term or example jobs, tracks US and UK decisions, exports a versioned manifest, accepts locally produced recordings with provenance and matching hashes, and provides listening review before activation. Audio approval is independent of text publication. No synthesis is performed during study. Future administrative work includes user management, release visibility, expanded authoring, alias and archive tools, and audio retirement.

## Delivery and acceptance

Use one same-origin Cloudflare Worker with Static Assets and separate CORE and AUDIO D1 stores. The app uses email OTP for an allowlisted audience. Protect authenticated routes, check editor roles and request origin, and keep personal values out of diagnostics. Secrets belong in the deployment environment.

Immutable hashed assets cache for one year. The HTML entry, service worker and manifest revalidate. Build and verify a complete new shell before activating it at a safe cold start. A corrupt download must preserve a working session. Reuse unchanged files and retain the previous release’s required assets. Catalog, locale and audio revisions advance independently. A foreground check becomes eligible after twelve hours. Provide a manual check in Settings. Warm study works without a required request.

The engineering targets include a warm launch within 500 ms, grading within 50 ms, cached audio within 100 ms and a 150,000-byte gzip entry budget for JavaScript and CSS. Aim for the refresh rate that the browser and display expose. Measure frame pacing on real devices. The [performance contract](../app/kit-v7/contracts/PERFORMANCE.md) defines the full protocol.

Validate WCAG 2.2 AA, keyboard and screen-reader operation, enlarged text, contrast, touch targets, safe areas, short displays, long localized copy and interruption recovery. Test installation, updates, offline relaunch and backup recovery on real iPhone and Android hardware. Include VoiceOver, TalkBack, sustained study and an owner trial. Local automation and static images do not provide release approval.

## How to resolve competing references

1. Preserve the owner's explicit decisions on English-only learning, local progress, swipe directions, reversible hiding and the selected mobile direction. Use the [swipe amendment](../app/review/SWIPE-GESTURES.md) for gesture behavior.
2. Use the [exact v7 specification](../app/kit-v7/FLUENT-SPEC.md) and [domain contracts](../app/kit-v7/contracts/) for product and technical details. Apply the [independent re-review](../app/review/FABLE-V7.md) and [accepted corrections](../app/review/AGREED-CORRECTIONS.md). Preserve the original files for comparison.
3. Use the [design brief](Fluent_UI_UX_Design_Brief.md) and [selected phone views](../Design/README.md) for visual intent. Their placeholders, sample counts, audio controls and copy do not establish production capabilities, privacy changes or content approval.
4. Use the [implementation map](Implementation.md) and actual code for the current state. The previous UI, historic drafts and test evidence describe earlier work. The v7 contracts still include work beyond this implementation.

Fluent excludes social feeds, rankings, streak incentives, remote learning analytics, automatic publication, advertising, external runtime AI, speech grading and forced cloud backup. Keep attention on learning English.
