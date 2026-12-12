# Implementation sequence and acceptance gates

Use CI for unit, integration and Playwright (Chromium/WebKit); actual installed PWA on physical iPhone is mandatory. Automated WebKit is not a substitute for iOS. All gates are pending until evidence exists. Reference SQL validation is not API implementation.

| Gate | Required verification |
|---|---|
| A — Foundation | Strict TS, lockfile, reproducible build, versioned D1 migrations, same-origin local dev, no external dependencies at runtime. Deploy staging on Free; real email delivery to verified owner address, then family member. |
| B — Vertical slice | Two member accounts + admin; 10 reviewed entries and sample audio; login, study, capture, submit, approve, catalog update. All actions work on mobile and desktop. No learning upload. |
| C — Privacy | Inspect browser requests and D1 schema during 100 reviews, offline review, backup and account switch. No ratings, due dates, FSRS state, private notes, preferences or progress transmitted. User B cannot see A's pending submissions or local history; direct admin URL/API denied. |
| D — Auth | Wrong OTP five attempts, expired OTP, resend, parallel verification (one success), rate abuse, email enumeration, revocation, session expiry, sign out without data loss, last-admin guard, CSRF/Origin, stored XSS in submitted text, SQL injection, account switch. |
| E — Editorial | Offline capture -> reload -> retry -> one submission; private-only no request; missing definition inbox only; same term different sense; approve/merge/reject/cancel; concurrent admin conflict no orphan publication; resolution before catalog arrival; new sense vs equivalent history transfer; archive tombstone; no published draft leakage. |
| F — FSRS | Official model fixtures, 1/3/4 ratings and imported 2, learning/relearning, max interval, fuzz, siblings, leech, timezone/day boundary, clock rollback, undo, double tap, concurrent tabs, interrupted storage transaction, reload/resume, model upgrade and backup replay. |
| G — Audio | Pilot listening tests US/UK and technical acronyms, pending/identical/separate Admin state and hide unavailable learner controls, speed/pitch, missing audio, cache, Safari range, stale revision, invalid hash, ZIP traversal/bomb, duplicates, partial import, cross-D1 pointer failure and retry, listening approval before active. |
| H — Offline | Install on iPhone; download selected set; airplane mode; cold reopen offline; study/review/capture; restart; low storage, quota error, eviction simulation; reconnect submit once; offline admin disabled; update shell only after commit; local backup export/import on same/different device, no upload. |
| I — UX | Physical iPhone at 320/375/390/430 CSS px as feasible, portrait/landscape, safe areas, one hand, keyboard opening on capture, readable long examples, 200% zoom, VoiceOver, keyboard nav, contrast, dark/light, reduced motion, no focus loss or clipping. Review from screenshots plus actual interactions; fix before acceptance. |
| J — Performance and deploy | Measure compressed bundle, warm/cold launch, transition, audio latency, p95 Worker CPU and D1 usage; test 100–500 catalog pages/requests within free quotas; backup/restore, rollback, verify sender restrictions and cost. No paid auto-upgrade. |

### Design review checklist

- The default route opens the next due card without a CTA or dashboard. Resume a valid interrupted card; secondary actions remain quiet.
- Reveal does not move the primary control unpredictably; buttons fit even on narrow screen. Tap response immediate; no mandatory animation wait.
- No invented retention, streak, rankings or mastery. No punitive feedback for forgetting.
- Pending labels explain who can see the item; empty states offer next step. No disabled UK/audio control in Study; pending is different from no variant in Admin.
- No visual copying of competitor brands. Real typography/spacing, no generic gradient hero or meaningless microcopy.

### Ship order

1. Foundation + auth feasibility test before any production deployment.
2. Vertical slice + polished study/capture/library screen, actual iPhone trial.
3. Local FSRS and backups with fixture tests; moderation and catalog delta reconciliation.
4. Audio pipeline and offline packages, complete admin.
5. Import candidates, approve verified initial collection and audio pilot; then expand in batches.
6. Full QA and production deployment. Continue editorial improvements independently of app releases.


Performance and update gates in `PERFORMANCE.md` are additionally mandatory.

Locale and performance contracts add mandatory gates.

**v7 release gate:** canonical master §3 and `PROGRESS.md`. Physical Android Chrome installed PWA as well as iOS; 100-card fatigue test, long localized text, screen readers, keyboard, equal rating emphasis, progress fixtures (including zero denominator, first failure plus later success, undo, young/mature, period boundary). Design sign-off only after actual device review.

### Fable follow-up (mandatory before release)
- 100 actual cards including 20 longest, all four reviewed locales, five portrait sizes 320×568 through 430×932 plus landscape and desktop; fixed rating/nav rects and headword anchor between faces at each size. 200% zoom and largest system text with no clipping; adaptive mode allowed. All primary labels fit at standard text size.
- Fifty rapid double taps on Reveal, fifty on final rating; zero unintended grades or completion dismissals. Cross-tab/keyboard/repeated gesture tests and failure-injection on actual IndexedDB. Undo within three seconds one-handed.
- Sign-in and keyboard capture, native back, 100-card fatigue and ten interruptions on physical phones. VoiceOver/TalkBack announce question and answer exactly once, no focus loss. Measured shipped contrast, sunlight/night, safe areas.
- 20,000 event backup/restore fixture on second device; verify monthly reminder and recovery paths. Retention compared to documented eligibility, official FSRS fixtures. Two-week owner trial installed on both platforms as feasible. No claim of release compliance until evidence.
