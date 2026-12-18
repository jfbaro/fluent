# Reading Admin › Health

Admin › Health shows what goes wrong on learners' phones: faults, crashes, launches that never started, storage that
is running out and updates that wait, by release and by browser and system ([decision 0116](../decisions/0116-faults-reach-admin-health.md)).
Errors of the Worker itself are in Cloudflare's logs (last section).

## Where the numbers come from

Each phone keeps a summary of its day and uploads it about once a day; a day with a fault goes within the hour, as
soon as the app is open with a connection. So a new release shows its first numbers the same day, and a phone that
stays offline shows them when it is back. Phones with usage statistics off in Settings › Account & data never report.
Faults from a phone with nobody signed in wait on that phone up to 7 days for a sign-in.

Choose 7, 30 or 90 days at the top. Each table counts phones (installs), not people.

## After each release

Open Health on the site you deployed (staging first) a few hours later and compare the new release's row in
**Releases** with the one before:

| Column | Look for |
| --- | --- |
| Failed launches | Any, on a new release: a launch that could not start or never showed its first screen. Two failed starts in a row on a phone take it back to the release before by itself |
| Crashes | More per launch than the release before: the browser or the system ended the app while it was on screen |
| Errors | Many more per launch than before |
| Failed saves | Any: a rating, hide, undo or the day's plan could not be stored |
| Audio, Offline and updates, Storage full | More than before. Offline and updates also counts rollbacks and downloaded files that failed their check |
| Launch time | The median or "9 in 10" much slower than before |
| Smooth frames | A lower share than before |

If the new release is worse, go back first and look later: Admin › Releases › Republish on the release before
([decision 0109](../decisions/0109-the-way-out-of-a-bad-release.md)). Phones take it at their next launch.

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
  curl -s https://fluent.jfbaro.workers.dev/assets/index-B1c2D3e4.js |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=s.split("\n")[1-1];console.log(l.slice(2345-300,2345+200))})'
  ```

  Replace the file name, line and column. The function names around it are usually enough to find the source file.
- `sw.js:…` is the service worker. `/sw.js` on the site is always the newest one; for an older release, check out its
  commit (Admin › Releases shows it), run `npm run build` and read `build/worker-assets/sw.js`.

The **Releases** column says which releases had the fault, so a fault that stops at a release was fixed by it. The
**Browsers** column says where: a fault on one browser only is usually that browser's quirk.

## Storage and updates

From each phone's latest day:

- **Nearly full**: less than a tenth of what the browser allows Fluent is left. Recordings fill it first.
- **Data not kept for sure**: the browser did not grant persistent storage and may clear Fluent when the phone runs
  short of space. A backup (Settings) protects the learner.
- **iPhones in a browser tab**: Safari deletes a site's data after 7 days without a visit unless it is on the Home
  Screen. A high number means the Home Screen note should be easier to follow.
- **Update waiting for its download, a sign-in or space**: phones that found a newer release but cannot take it yet
  ([decision 0106](../decisions/0106-no-phone-stays-behind-in-silence.md)).

## Switching fault details off

**Fault details › Switch off** (on each site separately) makes the Worker drop fault details from then on, and
phones stop recording them at their next upload. Error counts go on. Use it when a fault floods the table or anything
in it looks wrong; switch it on again once fixed.

## Errors of the Worker

The Worker writes its own uncaught errors, with their stack, to Workers Logs: Cloudflare dashboard › Workers & Pages
› `fluent` (or `fluent-staging`) › Logs, kept 7 days. Only 1 request in 10 is logged
([decision 0017](../decisions/0017-metrics-and-alerts.md)). To see every request for a while, change
`head_sampling_rate` in `tools/release/setup-cloudflare.mjs`, run `npm run setup:cloudflare` for that site (staging
first; production is gated like a deploy), and change it back afterwards: at 1.0 every request's IP address is kept
for 7 days, and the free plan stops taking logs after 0.5 GB a day.

## Issue report attempts

Each tap opens the GitHub form. A row confirms only the tap, even if the learner closed GitHub.
Look at the release and recent faults to investigate. A fault may be unrelated. A day with an
anonymous count shows when the server received it and has no account or device details.
Health shows the latest 100 rows in the selected period ([0150](../decisions/0150-issue-attempts.md)).

## Daily cleanup

Health shows the last finished run in UTC. Open the line to see how many
usage rows, issue attempts, expired sessions and other records it removed.
If no run has finished or the last one is over 48 hours old, check the ten-minute
cron, Workers Logs for `cleanup`, D1 availability and migration 0013. Look at
`cleanup_runs` for the start, slice count and last error. A failed slice retries
from the remaining dates. Leave the source rows and totals in place.

Usage, phone counts and exports with account details cover at most 30 days.
The 90-day view also includes anonymous totals. Older release rows include
fault counts without phone identities. An old release can therefore show a
fault with zero recent phones. Return dates stay with the account (0236).
