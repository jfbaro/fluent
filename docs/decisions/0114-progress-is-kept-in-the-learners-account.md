# 0114 Progress is kept in the learner's account

**Current scope.** The D1 destination and full-history restore are superseded by
[0233](0233-phone-checkpoints.md) and [0234](0234-learner-store.md). See [0188](0188-sign-in-recovery.md) for
initial restore, [0235](0235-session-routing.md) for sessions and [0241](0241-high-load.md) for automatic save
timing. [0550](0550-hide-question-follows-the-account.md) adds the answer to Hide card's question to what is kept, and
[0551](0551-study-pronunciation-and-listen-follow-the-account.md) every other choice on Study, Pronunciation and Listen.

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

- **What the learner sees.** Settings › Account & backup has a section, "Save progress to the cloud" (the owner's
  choice on 15 December; one string, `accountProgress`, so the name changes in one line): a switch **Save
  automatically**, on by default and each phone's own choice; **Last saved**; and **Save now**, which works with the
  switch off too. Offline, signed out, a newer Fluent needed, or a failed try each say so in plain words. The backup
  file stays below it, for those who want a copy of their own.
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
- **A long history.** Ratings from before this decision have no memory after them. The first rounds give each one its
  memory, a few cards at a time so that nothing holds the screen, and send them in batches of at most 400 changes and
  64 KiB. An automatic run does up to 20 rounds; when more is waiting, the next run follows 10 seconds later while the
  app is on screen (up to 20 runs in a row, then the usual 5 minutes), so two years of study reach the account within
  about half a minute of use instead of 5 minutes per 20 rounds. Save now keeps going until nothing is left and never
  says "saved" when it stopped short: it says the save failed. Every read of the whole history (the profile, Progress,
  the share invitation, Listen's start) goes through `UserDb.allReviews()`, which reads it in parts of 500 so that
  the page is never held for a whole store at once.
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
- Measured (`npm run test:perf:sync`, headless Chromium, CPU slowed four times, 1,600 cards and 20,000 ratings from the
  release before sync, 30 seconds of answering): with Save automatically off, p95 frame 16.7 ms and one long task of
  64 ms (the history read at launch, which was there before). With it on, the first upload of everything took 30
  requests and about 7 MB, was all on the server after 26 seconds, and added 3 long tasks (the longest 125 ms) and a
  p95 of 16.8 ms; an answer was stored in a median of 54 ms (slowest 118 ms). A new phone signed in to that account
  showed its first card after 7.7 seconds with all 20,022 answers merged, in 8 requests and 490 KB, with no frame over
  84 ms. Before the work on `seal`, `fillAfter`, the parts of 500 and the runs of 20 rounds, the same history cost
  37 to 65 long tasks (up to 400 ms) and stopped after 13,752 ratings (R131). Two years of daily study is the
  worst case, and the first upload happens once per phone.
- Download size, measured on `main` at 216f966 and with this work added: the launch scripts go from 120.1 to
  124.5 KB gzipped (the queue, written on the way to every rating, the four study settings and the Account section's
  copy) and all the scripts from 167.1 to 178.9 KB (the merge, the engine and the Account screen, which load after
  the first card). With the other changes that reached `main` the same day (faults, the own address, the Home Screen
  steps) and the writes that report a refused store as itself (R133), the merged tree measures 126.8 KB for the launch
  scripts, 182.0 KB for all the scripts and 11.6 KB for the styles (the Account section, a switch that goes under a
  long label, balanced group titles). The budgets in `tools/quality/budgets.json` rise for it, from 122.5 to 127.5 KB,
  from 170.5 to 182.5 KB and from 11.5 to 11.7 KB.
- Known limits: a release from before this decision that is put back after one that has it does not queue the hides,
  Progress estimates or settings changed meanwhile, so those do not reach the account (answers and expressions are
  found by what is stored and do). iOS has no background work: a phone the system kills before the app leaves the
  screen keeps up to 4 minutes of changes until the next open.
- Tests: `tools/quality/progress-sync-server.test.mjs` (the Worker's checks and storage), `progress-sync-devices.test.mjs`
  (several phones, random study and faults, every phone ending the same), `apps/learner/src/lib/progress/progress-sync.test.ts`
  (when rounds run and what a failure waits for), `tests/browser/account-progress.spec.ts` (a new phone, undo across
  phones, the switch off, offline, a session that ended, a slow account), and `tests/perf/progress-sync.mjs`
  (`npm run test:perf:sync`: frames, long tasks, requests and times with a large history; report only, like the
  frame timing).
