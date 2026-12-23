# 0011 Usage statistics

**Current scope.** The collection switch was superseded by [0023](0023-learner-profile-on-the-phone.md). See
[0116](0116-faults-reach-admin-health.md) for faults, [0150](0150-issue-attempts.md) for issue taps,
[0236](0236-daily-cleanup.md) for retention, [0237](0237-admin-analytics.md) for verified Admin totals and
[0483](0483-hot-spots.md) for hot spots (moves, taps on named controls, where the app is put away) and
[0570](0570-usage-in-the-learners-store.md) for where reports are kept: each learner's own store.
Private progress travels separately under [0114](0114-progress-is-kept-in-the-learners-account.md).

**Decision.** The learner app records how it is used and how it performs, stores that on the phone, and uploads
it about once every 24 hours so the owner can improve the app.

- **What is recorded**, as one summary per install per UTC day ([0015](0015-server-time-is-utc.md)): counters (sessions, time in use, ratings by
  outcome, swipes by direction, swipe, Review sheet or keyboard, undos, hides, gesture guide and swipe layout
  changes, audio plays by source and slot, screens opened, backups, updates adopted, errors), timing histograms
  (launch to first card, saving a rating, audio start, slowest frame of each motion), frame pacing of swipes,
  screen changes and library scroll, and the device context (platform, installed or tab, viewport, theme,
  language and study settings, swipe layout, release, storage). Errors are counts only, never their text
  ([0069](0069-error-counts.md)). Every
  counter is listed with its meaning in `COUNTER_NOTES` (`packages/shared/src/usage-notes.ts`) and in the admin.
- **What is never recorded**: which card, card text, personal expressions, notes, typed text or answers.
- **Offline**: counting is in memory; changes reach IndexedDB `fluent-usage` within two seconds (and through
  localStorage when the app is closed mid-way). Days wait there, up to 45 days, until an upload succeeds.
- **Upload**: at launch, on reconnect, on return to the app and hourly while open, but at most once per
  24 hours after a success, at a moment drawn in the session ([0480](0480-spread-usage-uploads.md)). Failures back off up to six hours. Chrome on Android can also upload from the
  service worker after the app is closed (Background Sync and Periodic Background Sync).
- **Server**: `POST /api/v1/usage` validates every field (`sanitizeDay`) and keeps the highest revision of each
  (user, install, day) in D1 `usage_days`, so repeats are harmless. Uploads must match the signed-in account.
- **Console**: Admin › Usage shows totals, a daily chart, study and gesture behaviour, audio, speed per
  platform, learners, phones and settings, and errors, with a JSON export.
- **Switch**: on by default; Settings › Advanced › Share usage statistics turns uploads off. Collection goes on
  and stays on the phone ([0023](0023-learner-profile-on-the-phone.md)).

**Amended by** [0023](0023-learner-profile-on-the-phone.md), [0064](0064-more-usage-statistics-and-listen-counts.md), [0066](0066-admin-shows-who-comes-back.md), [0069](0069-error-counts.md) and [0480](0480-spread-usage-uploads.md).

**Amends.** [0002](0002-learning-history-stays-on-the-device.md): daily aggregates now reach the server. Per-card
learning history still does not. The earlier product guide's exclusion of remote learning analytics no longer applies.

**Why.** The owner wants to see real use and real performance to improve the app. Lab tests cannot certify
60 fps on learners' phones; field frame timing can. Aggregates per day answer those questions without moving
learning history off the phone.
