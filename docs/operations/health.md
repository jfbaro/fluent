# Reading Admin › Health

Admin › Health shows what goes wrong on learners' phones: faults, crashes, launches that never started, storage that
is running out and updates that wait, by release and by browser and system ([decision 0116](../decisions/0116-faults-reach-admin-health.md)).
It also shows the latest cleanup, attempted issue reports and owner alerts.
Review [Worker errors](#errors-of-the-worker) separately.

## Where the numbers come from

Each phone keeps a summary of its day and uploads it about once a day, at a moment drawn in the session (0480); a day with a fault goes within the hour, as
soon as the app is open with a connection. So a new release shows its first numbers the same day, and a phone that
stays offline shows them when it is back. Switching off usage sharing stops those uploads. Deliberate issue taps still
produce an anonymous count.
Faults from a phone with nobody signed in wait on that phone up to 7 days for a sign-in.

Choose 7, 30 or 90 days at the top. Phone counts refer to installations.
Detailed phone history covers at most 30 days. Older totals can still show a
fault without identifying a phone. An issue attempt counts a tap.

## After each release

Open Health on the site you deployed (staging first) a few hours later and compare the new release's row in
**Releases** with the one before:

| Column | Look for |
| --- | --- |
| Failed launches | Any, on a new release: a launch that could not start or never showed its first screen. Check whether an unconfirmed release recovered to a previous verified copy |
| Crashes | More per launch than the release before: the browser or the system ended the app while it was on screen |
| Errors | Many more per launch than before |
| Failed saves | Any: a rating, hide, undo or the day's plan could not be stored |
| Audio, Offline and updates, Storage full | More than before. Offline and updates also counts rollbacks and downloaded files that failed their check |
| Launch time | The median or "9 in 10" much slower than before |
| Smooth frames | A lower share than before |

If the numbers deteriorate, keep the first evidence and follow the
[rollback guide](deploy.md#rollback). Check the local library and session
readers, account store and pending mail before choosing a compatible release.
Preserve the affected phone and its history.

## Reading a fault

Each row of **Faults** is one kind of fault, with the error's name and where it happened. What each kind means is
listed under **Fault details**, and shows when you hold the pointer on it. A few names to know: `QuotaExceededError` (the phone is full), `UnknownError` or `InvalidStateError`
from saving (the browser lost or closed the database), `BlockedError` (another tab holds an older Fluent open),
`NotAllowedError` (the browser refused to play), `MediaDecode` and `MediaNetwork` (a recording could not be read or
fetched).

**Where** is either a word or a place in Fluent's code:

- Words: `rate`, `hide`, `undo`, `plan` (saving); `recorded`, `voice`, `listen` (audio); `account` (the learner's data
  could not be read at launch); `register`, `navigate` (the service worker); `download` (a release download refused
  for space); `page`, `assets`, `content`, `releases` (a file the installed app needed was missing and the network
  failed too); a screen name such as `library` (where a crash happened).
- `index-B1c2D3e4.js:1:2345` is line 1, column 2345 of that file of the release. Old files stay published, so read the
  code around it from the live site (they need no sign-in):

  ```bash
  curl -s https://fluent.barolab.dev/assets/index-B1c2D3e4.js |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=s.split("\n")[1-1];console.log(l.slice(2345-300,2345+200))})'
  ```

  Replace the file name, line and column. The function names around it are usually enough to find the source file.
- `sw.js:…` is the service worker. `/sw.js` on the site is always the newest one; for an older release, check out its
  commit (Admin › Releases shows it), run `npm run build` and read `build/worker-assets/sw.js`.

Use **Releases** and **Browsers** to narrow the reproduction. Check reporting
volume and upload delay before concluding a release fixed a fault.

### Examples of a fault

**Examples** on a fault's row shows its newest 20 reports of the last 7 days ([0481](../decisions/0481-fault-reports.md)).
A phone sends the first of each fault of a day at once, so a report usually arrives within a minute. Each one names the
account, the release, the system and the browser, and holds:

- the message, with quoted text, addresses, links, long codes and numbers replaced by `<text>`, `<email>`, `<link>`,
  `<id>` and `#`: only the browser's own words are left;
- **Stack**: every place in Fluent's own scripts the stack named, innermost first, read like **Where** above. Under
  each one, Admin shows the source file, line and column and the function's name from the script's private source
  map ([0484](../decisions/0484-private-source-maps.md)); releases from before it, and `sw.js`, have none;
- **Last actions**: the last 20 counters the learner added before it, with how many seconds before, such as
  `screen.study` or `rating.knew`. Their meanings are in `packages/shared/src/usage-notes.ts`.

The server keeps at most 20 reports of one fault a day, and every report sent with Report an issue (marked so).

To see one person's reports and recent days, find them in People and open **Last 7 days**
([0482](../decisions/0482-person-last-7-days.md)).

## Storage and updates

From each phone's latest day:

- **Nearly full**: less than a tenth of what the browser allows Fluent is left. Recordings fill it first.
- **Data not kept for sure**: the browser did not grant persistent storage and may clear Fluent when the phone runs
  short of space. A backup (Settings) protects the learner.
- **iPhones in a browser tab**: browser storage can be evicted. Check the Home Screen guidance,
  confirmed account save and file backup before moving between installations.
- **Update waiting for its download, a sign-in or space**: phones that found a newer release but cannot take it yet
  ([decision 0106](../decisions/0106-no-phone-stays-behind-in-silence.md)).

## Switching fault details off

**Fault details › Switch off** (on each site separately) makes the Worker drop fault details and reports from then
on, and phones stop recording them at their next upload. Reports already kept go after 7 days. Error counts go on. Use it when a fault floods the table or anything
in it looks wrong; switch it on again once fixed.

## Errors of the Worker

Setup enables Workers Logs with `head_sampling_rate` set to 0.1. Check the
affected Worker and UTC interval. A missing sample cannot rule out an error.
Check provider retention on that site. Keep sessions, addresses, mail bodies
and learning data out of incident reports.

## Owner alerts

Health keeps the latest incident or recovery for each kind. Review the count
and UTC time, then compare recent windows. A missing sample can delay a rate
warning. A warning can repeat after an hour. Only the owner authenticated
with Google can register a push device. Telegram is optional. The independent
watcher cannot write to Health during an outage. See
[delivery and watcher setup](deploy.md#owner-alerts-0242).
A successful release check and successful alert delivery are separate results.

## Issue reports

Open an entry in Issue reports to read the message and see the account email
and UTC delivery time. Health lists every kept report, newest first, 50 at a
time: Show older reports reads the next page along the time index, the same
few rows whether there are 100 reports or 50,000. The period above does not
filter them. Only Send report sends text. A lost receipt can be retried
without duplicating the report. Reports expire after 13 months or with the
account ([0462](../decisions/0462-private-issue-reports.md), [0491](../decisions/0491-issue-reports-in-pages.md)).
A report can carry one screenshot the learner chose and, with usage sharing on, the app and device: Health shows them
under the message. Screenshots go after 60 days ([0523](../decisions/0523-report-form-screenshot.md)).

## Issue report attempts

Opening the editor counts once even if the person cancels. With sharing on,
this also asks for an immediate usage upload. The account, time, release,
language, platform, install and browser details can accompany the tap.
Diagnostics can add up to five recent fault groups. With sharing off the
request carries just a random key. No issue text or study data is included.
Look at the release and recent faults to investigate. A fault may be unrelated. A day with an
anonymous count shows when the server received it and has no account or device details.
Attempts expire after three calendar months. Health shows the latest 100 rows in the selected period ([0150](../decisions/0150-issue-attempts.md)).

## Daily cleanup

Health shows the last finished run in UTC. Open the line to see how many
usage rows, issue attempts, expired sessions, fault reports (after 7 days) and other records it removed.
**Clean up now** runs the same work at once, up to five slices of 500 rows (5,000 of the small rows sign-ins leave, [0573](../decisions/0573-long-lists-in-slices.md)), at any hour and again after the day's run
finished ([0481](../decisions/0481-fault-reports.md)). It says when part is left for the daily run, and asks you to
wait a minute when the daily run is busy. Each press goes to the audit log as `cleanup.run`.
If no run has finished or the last one is over 48 hours old, check the ten-minute
cron, Workers Logs for `cleanup`, D1 availability and migration 0013. Look at
`cleanup_runs` for the start, slice count and last error. A failed slice retries
from the remaining dates. Leave the source rows and totals in place.

Usage, phone counts and exports with account details cover at most 30 days.
The 90-day view reads the same anonymous totals of each day, which stay 13 months.
Each learner's store forgets reports after 31 days on its own (0570). The cleanup removes
only what was left in D1 by people who have not come back since the move.
