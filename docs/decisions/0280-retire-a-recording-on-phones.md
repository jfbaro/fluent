# 0280 Retire a recording that phones already hold

**Status.** Proposed, 18 December 2026. Nothing is built. If accepted, it amends [0039](0039-immutable-releases.md)
and [0109](0109-the-way-out-of-a-bad-release.md), and sections 8 and 10.2 of the
[cache and offline spec](../architecture/cache-offline-release-spec.md).

**Context.** The owner asked how the admin can take away a recording that learners have already downloaded. The idea:
a short-lived list of the files that are still active, which the app treats as the truth, so a downloaded recording
missing from it stays hidden; and a background job that slowly deletes the files the newest list does not name. The
owner added that the design must think through what can go wrong, so that nothing is deleted without need.

Most of this exists already:

- The learner page at `/` is the short-lived pointer. The phone asks for it at every launch and whenever the app
  comes back to the front or online ([0055](0055-updates-reach-an-app-left-open.md)), and gets a 304 when nothing
  changed. It names one immutable release manifest, which names the audio index and the Listen indexes. Those indexes
  are the list of active recordings, card by card.
- The app asks only for the recordings its active release lists. A recording left out of a release is already
  invisible from the launch that starts that release.
- Ten seconds after a new release has started, the service worker removes every file that no kept release lists
  (spec 10.2). It keeps the active release, the one before it, a release still downloading, and any release that a
  page used in the last 24 hours. If it cannot read a kept release's lists, it deletes nothing.

Reading the code (main `08deb94`) found five gaps:

1. A retired recording stays on the phone one release longer than needed, because the release before still lists
   it. With monthly releases that is a month. It is hidden, but it is still there.
2. Republish ([0109](0109-the-way-out-of-a-bad-release.md)) brings back an older release exactly, with the recordings
   retired since.
3. The server keeps serving the bytes. R2 keeps every published object, and Cloudflare keeps a copy at each location
   for up to a year ([0239](0239-clip-pass.md)).
4. The cleanup can delete Listen recordings that the newest release still uses. A Listen index is downloaded only
   when Listen opens (`listen-recordings.ts`), and the cleanup counts only the Listen indexes on the phone
   (`inventory()` in the service worker). After a release that changes a Listen index, Listen cannot open that index
   offline. If another release arrives before Listen is opened with a network, the old index leaves the kept
   releases, and the cleanup deletes the Portuguese and Spanish meanings and the narration lines. Two browser tests
   show both in Chrome (R290, R295; see the second check below).
5. Until [PR 197](https://github.com/jfbaro/fluent/pull/197) merges (R250), the browser's own HTTP cache keeps a
   second copy of every recording, which the service worker can neither see nor delete.

**Decision.**

1. **The release stays the only list.** No second list and no second pointer. Retiring a recording means publishing
   a release whose indexes leave it out, or name a new take in its place, through staging and Full like any release.
2. **Retirements are written down in Git.** `content/audio/retired.json` names each retired recording by digest,
   with its card, slot, language, date, reason and kind: `replaced`, `removed` or `withdrawn`. Building the content
   stops if a manifest still uses a retired digest, so a new master or a restored archive cannot bring one back. The
   release's audio index carries the retired digests in a new optional field. Its schema stays 1, and older service
   workers ignore the field.
3. **The cleanup deletes only what it can prove unused, and retired files sooner.**
   - When a release is staged, the service worker also downloads the Listen indexes of the languages it holds for the
     active release, about 136 KB compressed each. This closes gap 4 and is built first.
   - A retired file is kept only for a page that is open now. The release before and the 24-hour rule no longer keep
     it. Every other file keeps today's rule.
   - Besides after a new release starts, the cleanup also runs at a launch when the active release has started and a
     retired file is still on the phone: after the first card, in idle time, in small batches, with or without a
     network.
   - A file's download record is removed before its bytes, so a cleanup that is cut off never leaves a record of a
     file that is gone. Bytes left behind are found by the next cleanup.
   - Nothing downloads a retired file again, not even for an old page.
   - The cleanup touches only Cache Storage (recordings, release files and saved release pages) and the download
     records. It never touches the learner's database: history, notes, settings, the Listen place or work not yet
     sent (commandment 29).
4. **Withdraw only when a recording must never be heard again**, such as a legal request or a wrong or offensive
   recording. After the release without it is live on both sites, `npm run audio:withdraw` deletes the object from R2
   on staging and production and purges Cloudflare's copies. Cloudflare
   [documents](https://developers.cloudflare.com/workers/reference/how-the-cache-works/) that Purge Everything
   removes Cache API entries and that some other kinds of purge do not. This is the only time a published object is
   deleted. The order matters: deleting first would leave Download library unable to finish on every phone, because
   it tries the missing file again and stays paused.
5. **Republish refuses an older release that uses a withdrawn recording.** It names the cards and says to publish a
   new release instead. Which generations use the recording is worked out on the owner's Mac when the withdrawal is
   prepared, and travels in `retired.json` with the Worker, so a Republish reads nothing more. A release with replaced
   or removed recordings can still be republished; its confirmation says that recordings retired since come back
   until the next release.
6. **No instant button in the admin for now.** The Worker cannot build a release, and a switch outside the release
   would be the second list this record rejects. A later step can show the retired list in the admin.

**Cases.**

| Case | What the learner sees | When the file leaves the phone |
| --- | --- | --- |
| A recording replaced by a new take | The new take, from the launch that starts the release | Retired: about 10 s after that launch. Not retired: after the next release, as today |
| A card removed from the catalog | The card is gone; its history is not touched | As above |
| A bad recording with no new take yet | The device voice for that card ([0006](0006-device-voice-until-recordings-exist.md)) | As above |
| A legal request | As above. New downloads stop minutes after the withdrawal | As above. The server copies are deleted |
| A phone offline for weeks | Nothing changes and nothing waits | At its first launch with a network, then the cleanup |
| Listen playing that card | It plays on; the open page keeps the file | When that page closes or moves to the new release |
| Two tabs on two releases | Each keeps its own recordings | When no open page uses it |
| The new release fails to start | It rolls back with every recording there: the cleanup runs only after a release starts | Not yet |
| Republish of an older release | Its recordings come back, but a withdrawn one makes Republish refuse | As for that release |
| Retired by mistake | Remove the entry and release again; the phone downloads it when the card needs it | A withdrawn one is uploaded again from the archive ([0146](0146-recordings-are-server-data.md)) |

**Rejected.**

- **A separate short-lived list of active files.** It repeats the release, so the two can disagree, for example
  after a Republish. A list of every active file is as large as the audio index (about 450 KB compressed for 9,696
  recordings), so a short life means downloading it often. Checking it adds a request to every launch of every phone,
  where the page check already answers with a 304. When it expires offline, the app either keeps using it, which
  changes nothing, or hides recordings, which breaks offline first.
- **Recordings that expire after some days without a network.** A learner on a long trip would lose audio.
  Commandment 28: no network is the normal case.
- **Hiding a retired recording as soon as the new release is found, before it starts.** It breaks the rule that a
  release changes only at a navigation (0039, commandment 27) to win minutes: the app already moves to a ready
  release when the learner comes back after five minutes away (0055).
- **Deleting everything only the release before uses.** It would delete recordings that a Republish needs and make
  Download library fetch them again. Only retired ones go early.
- **A server switch that clears phones, or `Clear-Site-Data`.** Rejected in 0109: one mistake would destroy what
  Fluent promises to keep.
- **Checking every recording against a list in D1.** One query and about 124 ms per recording, which the clip pass
  (0239) removed. Deleting the object from R2 gives the same answer for free.
- **Reading an older release's indexes when Republish is pressed.** About 2.9 MB of JSON in one request, which risks
  the free plan's processor time. The Mac works it out once instead.

**Costs.** No request is added to a launch. A release that retires anything costs each phone one new audio index
(about 450 KB compressed) and each changed Listen index it holds (about 136 KB), once. Retirements should ride a
normal release unless they are urgent. A withdrawal costs a few R2 deletions and a purge, both free. After a purge,
the first request for each recording at each Cloudflare location reads R2 again.

**Risks that stay.**

- A phone that never comes online keeps the recording. No design can reach it without breaking offline first.
- On iPhone, WebKit deletes all of a site's data together, recordings and the learner's database alike, when the phone
  is short of space, unless the site is persistent
  ([WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)). Fluent asks to persist, but
  the grant is the browser's choice. Keeping dead recordings makes this more likely, so deleting what is surely
  unused also protects the learner's data. A new voice for the whole catalog (0146) would keep two libraries, about
  twice the space, until the release after it; that needs its own decision.
- Until PR 197 merges, a retired recording can stay in the browser's HTTP cache, which only the browser clears.
  Build this after PR 197.
- A withdrawal needs the purge. A forgotten purge lets one Cloudflare location serve the recording for up to a year.
- Someone who copied the file off the phone keeps it. That is outside the app.
- The lossless archive in Google Drive (0146) is the owner's to clean.

**Second check, 18 December 2026.** The owner asked again that the cleanup run only at the right moment, never
slow the app or its animations, never do anything wrong, and where a phone could keep an old list although a new
release is live. This checks today's cleanup and the proposal against the code on main `e0a1ead`.

When it runs, and what it costs:

- It runs in the service worker, never on the page's thread. The page sends one message when its first card or Sign
  in shows; ten seconds later the worker cleans up, only if that launch started a new release and no update check is
  running. Motion runs on the compositor and the card's drag on the page's thread, so neither waits for it. What can
  wait is a file the page asks for at that moment, such as the card's sound.
- Measured in Chromium in the cloud container, processor slowed four times, with a full library in Cache Storage
  (12,168 small files): parsing an audio index of the real size (1.56 MB) took 9 ms; reading the list of files 258 ms
  in steps of at most 7 ms; deleting 9,696 files one by one 6.7 s, never more than 8 ms at a time. So a sound asked
  for during a cleanup starts at most a few tens of milliseconds later. Not measured: Safari, a real phone.
- The cleanup is not held open by an event, so a browser that stops an idle worker can cut it off. It deletes the
  files first and their download records last, so a cut-off cleanup leaves records of files that are gone. Smart
  download then counts them as used space and downloads less. Point 3 already asks for the record first; do it in
  batches too.

What could go wrong:

| Case | Result |
| --- | --- |
| A Listen index changed by a release, then another release, Listen not opened with a network between | **Wrong.** The cleanup deletes narration recordings the newest release still uses (R295) |
| Listen opened with no network after a release that changed its index | **Wrong.** "Your list needs the internet" although the recordings are on the phone (R290) |
| An update check that starts while a long cleanup runs | **Risk, found by reading.** The check can find a file already there that the cleanup deletes a moment later; that release then needs the network at its first launch. It needs a release published during a long cleanup that reuses files from a release older than the one before, such as a Republish |
| A kept release whose lists cannot be read | Safe: the cleanup stops and deletes nothing |
| A release that fails to start | Safe: rollback happens only before the release confirms it started, and the cleanup only after |
| Several tabs or windows | Safe: a page that is open keeps its release; a closed one keeps it for 24 hours |
| The phone's clock changes | Safe: only the 24-hour rule reads it; a wrong clock keeps more, and open pages are always kept |
| A full phone | Safe: the cleanup only deletes; a refused write stops a download, not the cleanup |
| The learner's database | Safe: the cleanup never opens it; R295 also checks that the history is unchanged |

Where a phone could keep an old list:

| Case | Result |
| --- | --- |
| A browser or Cloudflare keeps an old page | Safe: `/` is `private, no-cache` with an ETag that includes the generation, the worker asks with `cache: 'no-cache'`, and the headers check requires `private` on `/` |
| A stale `/sw.js` or a worker left waiting | Safe: never cached, the browser checks it itself (0109), and a new worker takes over at once |
| No network, a captive portal or a redirect | Safe: the check gives up quietly and the working release stays |
| Cloudflare's copies of files | Safe: they hold only files named by their content, so a new release has new addresses |
| How often it looks | At launch after the first card, when the app comes back to the front or online, and on Check for updates. The automatic looks happen at most once a minute |
| The database goes back in time (D1 Time Travel, which the scale guide suggests after a bad migration) or the publications table is made again | **Risk, found by reading.** New publications get numbers a phone has already seen, and phones ignore lower numbers as stale, so up-to-date phones skip releases until the number passes the highest they saw |
| A release that twice fails to say it started | By design it is set aside for good; the phone waits for a newer generation, which Republish makes |

Fixes proposed, each needing the owner's go:

1. **R290 and R295.** When a release is staged, also download the Listen indexes of the languages whose index the
   phone holds for the active release. Prototyped on 18 December: both tests fail without it and pass with it in
   Chrome. A later cleanup can also keep every file named by a Listen index on the phone until a newer index of that
   language is there.
2. **The race.** An update check waits for a running cleanup, and a cleanup stops when a check starts.
3. **The order.** Remove download records before files, in batches.
4. **Generations.** A publication never takes a number at or below the highest one ever published, kept outside D1,
   and the restore runbook says so.

**To build, if accepted.** First the Listen index fix, with its failing regression test. Then the retired list and
its build check, the cleanup changes, the withdraw tool and the Republish refusal. Unit tests cover what the cleanup
keeps. A browser test retires a recording, updates, and finds the file gone and the history untouched, also offline
and with Listen open. The update rehearsal ([0108](0108-every-release-is-rehearsed-on-old-phones.md)) adds a release
that retires a recording, and a refused Republish. The service worker part is planned before it is coded (CLAUDE.md).
