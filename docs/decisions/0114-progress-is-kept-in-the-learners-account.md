# 0114 Progress is kept in the learner's account

**Status.** Accepted. Recorded on 15 December 2026, at the owner's request. It replaces
[0002](0002-learning-history-stays-on-the-device.md) (history stays on the phone), changes the "no cloud sync" line
of [0037](0037-what-fluent-does-not-do.md) and the backup file of [0038](0038-backup-file-not-sync.md) from the only
copy to the second one, and changes when [0089](0089-a-backup-reminder-on-all-done.md) offers a backup. How phones
agree is [0115](0115-one-rule-for-progress-conflicts.md).

**Context.** A learner's progress lived only in the phone's IndexedDB. Deleting the Home Screen app, losing the phone,
letting the browser clear a site's storage or changing phones took it all, and the only protection was a backup file
nobody makes until it is too late (0089 reminds, but a reminder is not a copy). The owner asked for a copy in the
account, kept up to date automatically, that a learner can switch off, and that shows to the learner as a backup of
their progress for changing phones, not as sync between phones.

**Decision.**

- **What the learner sees.** Settings › Account & backup has a section, "Progress saved in your account" (one string,
  `accountProgress`, so the name changes in one line): a switch **Save automatically**, on by default and each phone's
  own choice; **Last saved**; and **Save now**, which works with the switch off too. Offline, signed out, a newer
  Fluent needed, or a failed try each say so in plain words. The backup file stays below it, for those who want a
  copy of their own.
- **A new phone.** Signing in on a phone with nothing stored (a new phone, a reinstall, storage the browser cleared)
  fetches the account's progress before the first card, for at most 15 seconds; the rest keeps coming after it,
  and a slow account never keeps the learner from studying. Signed in, a phone that has history does not wait.
- **What is kept.** Answers (with the card's memory after each), undone answers, hidden cards, expressions the learner
  added **with their private notes**, the day's Progress estimates and four study settings: new cards a day, topics,
  desired retention, longest interval. Everything else stays on its phone: the other settings, the plan, Listen's
  place, usage statistics (still only daily counts, [0011](0011-usage-statistics.md)).
- **Private still means private.** A private note is never sent to the editor: sharing an expression with the editor
  is separate, sends the term, meaning and language only, and is unchanged. The account's copy is read by the
  account's own phones and nobody else: no admin screen, endpoint or export reads it. The copy says so in every
  language (the section's text, the privacy page, the welcome and sign-in notes).
- **When it goes.** Offline first: nothing waits for it and study never touches the network. Every change is written
  on the phone, in the same IndexedDB transaction as the change itself, and waits in a queue there. A round runs 3
  seconds after the app opens, at most 4 minutes after a change (so a connected phone that is in use is never more
  than 5 minutes behind the server), every 5 minutes while the learner uses the app, 2 seconds after the phone is back
  online or the app back on screen (iOS can fail a request sent at once), and as the app leaves the screen, with a
  request that finishes after the page goes when it is under 64 KiB. With the switch off, only Save now runs a round.
  A round only sends what is new and brings what other phones sent. A failed round changes nothing: it is done again,
  after 30 seconds, then doubling up to 15 minutes; a session that ended stops the automatic rounds until the learner
  signs in again; the Worker's request to wait is obeyed. Two tabs share one round (Web Locks).
- **The Worker** stores each batch of changes once, numbered per account, after checking every change; it never
  merges or changes them (one table, `progress_batches`, migration 0009; one endpoint, `POST /api/v1/progress/sync`,
  which sends and receives in one request). A batch has a random id, so one sent twice is stored once. A phone reads
  the batches after the last number it has, and a batch it can no longer find under its cursor (the server lost data
  or was restored to an older copy) makes the phone send everything again. At most 400 uploads of batches per
  account per day.
- **Restart, eviction and update.** The queue survives closing the app, a long time offline, a cut request and a new
  release: there is no IndexedDB version change, so an older release simply ignores the keys it does not know.
  Reinstalling or a cleared storage is a new phone and restores from the account. A batch in a format newer than the
  phone's waits for an update, and the phone says so.
- **Sign-out and deletion.** Signing out sends what waits first, for up to 3 seconds. The account's batches are
  deleted with the account.

**Considered.** Sending the whole history as a snapshot each time (cost grows with the history, and the last phone to
send wins). A merge on the Worker, or a replay of every answer through the scheduler (CPU on the free plan, and the
result depends on which scheduler version ran). Durable Objects or R2 (new cost and moving parts where D1 does the
job). Background Sync or Periodic Sync (not on iOS, which is where the loss happens). A push message to wake the phone
(it needs the learner's permission to notify, which most never give).

**Consequences.**

- Cost on the free plan: a learner's day is about ten to thirty rounds that send something, each about four rows
  written (the batch, its two indexes and the upload count) and a read of what is new, often none. D1 Free allows
  100,000 rows written a day, so about a thousand active learners a day; a few dozen use under a tenth of it
  ([scale](../operations/scale.md)). Since 1 September 2026 D1 queries fail past the daily limits until 00:00 UTC: a
  round then fails like any other and is done again, and study is never affected.
- The privacy page, `AGENTS.md`, the commandments, the requirements and the pull request template say what is kept.
- 0089's backup reminder shows only when the progress has not reached the account for a week (the switch is off or
  the sync does not work), so it comes up for exactly those who have no other copy.
- Download size: the learner's launch scripts grow by about 4 KB gzipped (the queue, written on the way to every
  rating) and the lazy scripts by about 8 KB (the merge and the engine, loaded after the first card). The budgets in
  `tools/quality/budgets.json` rise by 3 and 11 KB for it.
- Known limits: a release from before this decision that is put back after one that has it does not queue the hides,
  Progress estimates or settings changed meanwhile, so those do not reach the account (answers and expressions are
  found by what is stored and do). iOS has no background work: a phone the system kills before the app leaves the
  screen keeps up to 4 minutes of changes until the next open.
- Tests: `tools/quality/progress-sync-server.test.mjs` (the Worker's checks and storage), `progress-sync-devices.test.mjs`
  (several phones, random study and faults, every phone ending the same), `apps/learner/src/lib/progress-sync.test.ts`
  (when rounds run and what a failure waits for), `tests/browser/account-progress.spec.ts` (a new phone, undo across
  phones, the switch off, offline, a session that ended, a slow account), and `tests/perf/progress-sync.mjs`
  (frames, long tasks and times with a large history).
