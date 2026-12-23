# 0116 Faults from phones reach Admin › Health, inside the usage statistics

**Status.** Accepted. Recorded on 14 December 2026. Amends [0011](0011-usage-statistics.md) (a day's record gains
faults, the browser and the system), [0017](0017-metrics-and-alerts.md) (its step 3, health per release, is done here)
and [0069](0069-error-counts.md) (the place in Fluent's own code is kept; the message and stack still never are).
Amended by [0481](0481-fault-reports.md): the first of each fault of a day also goes as a report with its stack's
places, its cleaned message and the last actions, kept 7 days. Amended by
[0571](0571-a-day-asks-d1-three-times.md): switching fault details off reaches every phone's upload within a minute.

**Context.** The owner asked for the smallest reliable way to see problems on real phones before learners report
them: errors, crashes, launches that fail, audio that does not play, storage that runs out, offline and update
failures, and on which release, browser and system they happen. No new service or cost, no third-party code, no
effect on study or on animation, nothing private, and nothing that competes with the learner's data for storage.

Fluent already counted script errors, failed saves, failed boots and failed audio (0011, 0069), with launch time and
frame pacing per release, and kept Worker logs (0017). What it could not do:

- tell one error from another: 0069 rightly dropped the text, and with it every clue to which code failed;
- see a page that the browser or the system ended while on screen (a crash, out of memory), or a launch that never
  showed its first screen;
- count a launch that failed before the learner's account opened: counts need an open account, so the failure the
  owner most needs to see was dropped (R122);
- see the service worker's own failures: a file that failed its check, a full phone during a download, a rollback,
  an installed app whose page was gone;
- upload soon after a phone's clock had once been far ahead: the next upload waited until that date (R123);
- tell browsers apart: a fault on Samsung Internet or inside Instagram looked like any other Android one.

**Decision.**

- **Faults ride in the usage statistics.** A day's record on the phone gains a list of faults: a kind, the error's name
  when it is one word (TypeError, QuotaExceededError, NotAllowedError), where it happened, the release generation, and
  a count. The daily upload (`POST /api/v1/usage`) carries them to `usage_days`. No new table, endpoint, migration,
  dependency or service.
- **Where** is a word for the place in the app (`rate`, `listen`, `navigate`, or the screen a crash happened on), or
  the first place in Fluent's own published scripts that the stack names, as file:line:column
  (`index-B1c2D3e4.js:1:2345`), preferring a file other than the shared `vendor-` one. Those files are public and the
  same for every learner. Any other address (another site, an extension, a file on the phone, anything with a query)
  is dropped on the phone, and the Worker accepts only those two shapes.
- **Kinds** (`FAULT_KINDS` in `packages/shared/src/usage.ts`, explained in `usage-notes.ts`): `script` and `promise`
  (uncaught errors), `boot` (the app could not start or read the learner's data), `save` (a rating, hide, undo or the
  day's plan not stored), `audio` (a recording, the phone's voice or Listen failed to play), `crash`, `launch`,
  `worker` (the service worker failed to register, or threw), `rollback` (a release failed to start twice),
  `integrity` (a downloaded file did not match its digest), `offline` (the installed app lacked a file it needed and
  the network failed too, or its own page was gone) and `space` (a download or Listen refused for lack of room). The
  first five keep their old counters (`error.js`, `error.promise`, `error.boot`, `error.save`, `audio.failed`).
- **Crashes and failed launches.** One small record in localStorage (`fluent.run`: release, first screen shown, on
  screen, which screen) is rewritten when it changes, synchronously, about 5 µs. Leaving the app, locking the phone
  or a reload hide the page first, so a page that ended while still on screen was ended by the browser or the system.
  The next launch reports a `crash` (with its screen) or, if no first screen was ever shown, a `launch`. A page ended
  in the background says nothing: phones do that all the time. Phones only: a computer can show two Fluent windows
  at once, and the one still open would read as the other's crash.
- **Before an account, and in the service worker.** Faults met before an account opens wait in localStorage, those of
  the service worker (which knows no account) in the usage database; the next start of the app counts them, for at
  most 7 days. The counts of the Add to Home Screen steps wait beside them (0119).
- **Bounds.** At most 20 different faults per phone and day, each counted rather than repeated (the Worker keeps 20
  too); details for 100 faults per page, then counters only; the service worker keeps each fault once per life, at
  most 50; Listen's quiet rule (0050, 0064) still drops the counter but keeps the fault, as a broken Listen is what it
  would otherwise hide.
- **Sent sooner, never before the first card.** A stored day with a fault may upload an hour after the last upload
  instead of a day. The app asks about 10 seconds after the fault, and any later chance (a launch, a return to the
  app, the hourly check, the service worker's background sync) takes it, as the stored days themselves say a fault
  waits. Not while a failed attempt's retry is pending, and not with fault details off. Nothing runs on the path to
  the first card.
- **Offline and full phones.** A fault goes to localStorage at once (the page may be about to end) and into
  IndexedDB later. A full phone that refuses IndexedDB keeps it in localStorage, up to 60 days, until there is room.
  A fault takes under 100 bytes and a day holds at most 20, so faults never compete with ratings or recordings.
- **Fault isolation.** Every fault path is wrapped and returns nothing; no fetch or navigation waits for it.
- **Remote switch.** Admin › Health › Fault details › Switch off sets `app_settings` `diagnostics` to `off`. The
  Worker then drops fault details on receipt and says so in its answer; phones stop recording them and stop sending
  early. Counters go on. Each site has its own switch, like `signUp` (decision 0077).
- **Browser and system.** The day's context gains `browser` and `os` with major versions only ("safari 26",
  "ios 26", "chrome 143", "android 15", "samsung 29", "in-app"), and `updateWaits` (what a newer release waits for,
  0106). The Worker names the browser and system from the upload's User-Agent header
  (`packages/shared/src/user-agent.ts`), so phones carry no parser and a new browser needs only a Worker change. An
  iPad that asks for the desktop site says Macintosh; the day's `platform`, which the phone works out from its touch
  screen, still makes it iOS. Chrome on Android tells every site Android 10, so then it says only "android". No
  model, no full version.
- **Admin › Health** (new section, English as the admin is, 0036): for each release and each browser and system,
  phones, launches, launch time, smooth frames and the problems (crashes, failed launches, errors, failed saves,
  audio, offline, space); the faults (kind, error, where, times, phones, releases, browsers); storage (nearly full,
  not kept for sure, iPhones in a browser tab) and updates waiting. Built in the Worker from `usage_days` for 7, 30 or
  90 days. A crash reported by the next release counts against the release that crashed. The Usage section's Errors
  panel moves here. How to read it: [`docs/operations/health.md`](../operations/health.md).
- **The Worker's own errors** stay in Workers Logs (0017), which now get the Error object, so the dashboard keeps its
  stack and groups it. The sample stays at 10%: at 100% every request's IP address and headers would be kept seven
  days, which this does not need, and the Free plan stops taking logs after 0.5 GB a day (Cloudflare's pricing page,
  read 14 December 2026). Raise it for a while to investigate, as 0017 says.

**Not chosen.** A third-party SDK such as Sentry: a subscription at scale, a larger download, and another place for
data to go. Cloudflare Web Analytics: page loads only, not the installed app's faults, through a third-party script.
Workers Analytics Engine: a new binding for data the usage table already carries. Sending each fault at once: costs
battery and requests, and one upload an hour is enough to see a broken release on its first day.

**Privacy.** A fault holds no card, rating, text, address or account. The privacy page says what is collected.
Turning usage statistics off in Settings › Advanced still stops every upload; faults then stay on the phone.

**Limits that remain.**

- A crash is read from the page's last state: two Fluent pages on screen at once (two windows of one browser in a
  phone's split screen) can count a crash that did not happen.
- A phone reports only when it uploads: one never online again, signed out for more than 7 days, or with statistics
  off never reports.
- A day's browser and system are those of the upload that carries it: a browser updated between a fault and its
  upload counts the fault on the new version.
- file:line:column points into minified code. Old releases stay published, so the live `/assets/` file still has it.
  Since [0484](0484-private-source-maps.md) Admin shows the source place from a private source map; the runbook
  shows how to read the code around it for older releases.
- Real phones were not tested (cloud container): Safari behaviour comes from CI's WebKit. Chrome's quota override
  (`Storage.overrideQuotaForOrigin`) limits Cache Storage but not IndexedDB, so the full-phone test makes IndexedDB
  refuse writes itself.
- The worker's `rollback`, `integrity` and download `space` faults have no browser test of their own: each is one call
  beside paths that the rollback, R110 and rehearsal tests drive.
- Alerts (0017 step 1) are still not built: the owner opens Admin › Health.

**Other offline-first risks found** (not changed here; each now shows in Health):

1. Safari deletes a site's data after 7 days without a visit when it is used in a tab, not from the Home Screen.
   Health counts iPhones in a browser tab; the Home Screen note (0024) is the remedy.
2. `lib/storage/db.ts` keeps a database connection for good once opened. When another tab upgrades it, or Safari loses its
   database process ("Connection to Indexed Database server lost"), every later read and write fails until the app
   is reopened. Shows as `save` or `boot` faults; reopening the connection is the next fix.
3. An upgrade blocked by another open tab now fails as `BlockedError`, so Health can tell it apart; the learner still
   sees the error screen until the other tab closes.
4. When the learner's data cannot be read, the app shows Sign in as if signed out. Now counted as `boot` on
   `account`; a better screen is a separate decision.
5. Recordings fill the quota before ratings do, and Safari tabs are never granted persistent storage. Health shows
   phones nearly full and those whose data is not kept for sure.
6. Listen keeps whole recordings in memory; an iPhone ending a long playlist for memory would show as a `crash` on
   `listen`.

**Consequences.**

- Size, against main at 216f966: the scripts before the first card grow 1.6 KB gzipped (120.1 to 121.7 KB), all
  learner scripts 167.1 to 168.8 KB, the service worker 8.7 to 9.6 of 12 KB. Naming the browser in the Worker rather
  than on the phone already keeps 0.4 KB of that off the phone. So `tools/quality/budgets.json` moves three budgets,
  each by one step: the first-card scripts from 120.5 to 122 KB (+1.3%), all learner scripts from 168 to 170 KB, and
  the admin from 48 to 50 KB (45.4 to 48.3 KB; online only, never on a learner's path). The 1.6 KB is the fault
  record (error names, places, the crash record, the stored-fault upload). Loading it in a script of its own on the
  first fault would take about 1 KB off the first card, but it would add a request on the path where the phone may be
  broken, so it was not done; it is the next step if the first-card budget must come back.
- Speed: frame pacing with the CPU slowed 4 times (`npm run test:perf`, twice on main and twice with this change):
  the 95th percentile frame is 16.7 to 16.8 ms in every scenario on both; frames over 20 ms were 3 of 668 on main and
  5 of 663 here, single frames in different scenarios on each run. Finding the place in a 12-frame stack takes about
  2 µs.
- At most one more request an hour, only after a fault. D1 keeps one row per phone and day, a few hundred bytes more
  on a day with faults.
