# 0106 No phone stays behind on an old release in silence

**Current scope.** The sign-in requirement for release files is superseded by
[0113](0113-releases-need-no-session.md). The daily phone check remains. See [0235](0235-session-routing.md)
for hourly session renewal.

**Status.** Accepted. Recorded on 14 December 2026. Amends [0038](0038-backup-file-not-sync.md) (180-day sessions)
and [0055](0055-updates-reach-an-app-left-open.md). Since [0113](0113-releases-need-no-session.md) releases and catalog
text need no session, so an ended session no longer holds a release back; it still holds back recordings.

**Context.** The owner asked whether an installed Fluent could stop updating for good, even after new releases. An
audit of the service worker, the release code and sign-in found two ways it could, both proved by a test that failed
on main:

- **A session that ended (R108).** The Worker serves releases, catalog text and recordings only to a signed-in phone.
  Its sessions last 180 days after their last use, but the cookie that carries them was set once, at sign-in, for 180
  days, and never again. So 180 days after signing in, however often they studied, every learner's browser would
  drop the cookie. Study needs no network, so the app kept working from the phone, while the service worker was
  refused every new release (HTTP 401) and stayed on the old one forever, with no word. The first learners would have
  reached that in June 2027. A session ended in other ways (an account blocked, every session ended, a phone unused
  for 180 days) led to the same silence.
- **A full phone (R110).** When the phone had no room, the new release's files could not be stored. The worker tried
  each file four times, then waited for the next check, which failed the same way, for as long as the phone stayed
  full.
- **Check for updates hid both (R109).** It said "Fluent is up to date" whenever no release was ready, including when
  a newer one had been found and could not be taken.

The audit also looked at the other ways a phone could stay behind and found them handled: `/sw.js` is never cached and
the page asks the browser to check it after every launch, so a broken worker can be replaced; a release that fails to
start twice rolls back by itself (tested); generations never go down, since a rollback publishes a newer one; a phone
offline for a long time looks again when it is back online; a phone whose storage the browser cleared installs the
newest release afresh. The learner page's 304 compares weak and strong ETags with the generation in them
([0073](0073-getting-the-most-from-http3.md)), so a 304 never hides a new release.

**Decision.**

- **Sessions in use stay signed in.** Once a day, after the first card and only online, the app asks the Worker who is
  signed in (`GET /api/v1/me`). The Worker's answer renews the session's cookie for another 180 days, with the same
  token, so the server's own record of the session (180 days after its last use, revocable as before) is unchanged.
  A learner who opens Fluent at least once in 180 days is never signed out by time.
- **An ended session asks to sign in again.** Only the Worker's own "signed out" answer counts; offline, a timeout or a
  server error say nothing. The app also asks at once when the service worker is refused a new release. Then the All
  done card offers "Sign in again: Your progress stays on this phone. Sign in again to get new versions of Fluent and
  new recordings." ahead of the other offers, and Not now puts it off until the next All done. Sign in opens over the
  open profile, with Back to study and the email filled in; study is never locked. Signing in with the same account
  keeps everything open and downloads the waiting release at once. Google's answer, which comes back as a page load
  on `/sign-in/google`, is collected there instead of being sent to study.
- **Check for updates tells the truth.** The service worker's status says what a found release waits for: its
  download, a sign-in or room on the phone (`updateWaitsFor`). Check for updates says so ("A new version of Fluent is
  out. Sign in again to get it." with a Sign in button; "A new version is out, but this phone is full. Free up some
  space and it downloads by itself."; "A new version is on its way. Fluent finishes downloading it by itself."), and
  says "up to date" only when nothing newer was found.
- **A toast with a button wraps its message, not the button.** The button's label stays whole and the toast keeps
  clear of the screen's edges, as the rule for words asks ([0048](0048-text-fits-instead-of-being-cut.md)) (the long
  Sign in toast showed "Ent/rar" before).
- **A full phone is not retried in vain.** A write refused for space ends that download at once; the next check tries
  again, and takes the release once there is room.
- **Smaller repairs in the service worker.** Its IndexedDB writes use the one `done()` helper of `lib/storage/db.ts`, which also
  settles when a write fails (some used to wait for success only, and would have held every later download and check);
  the time limit on a check covers the whole page, not only its first bytes; and a release this worker cannot read
  makes it ask the browser for a newer worker at once, not only at the next launch.
- Counted as `signIn.ended` (launches where the Worker no longer knew the session) and `signIn.again` (Sign in tapped).

**Not changed.** A blocked account sees the offer and cannot sign in, as before it could not; its progress stays on
the phone. A ready release still opens only at a launch or on the study card after five minutes away (0055): an app
always left on Listen or Settings takes it when the phone closes it. The owner must never recreate the publications
table: a phone ignores a generation lower than the highest it has seen, so a fresh table would be ignored until it
passed the old number (`docs/operations/deploy.md` says so).

**Consequences.** One small request a day per learner, after the first card, which reads D1 once. New copy in all
four languages. No learner has reached 180 days yet, so nobody should see the offer for that reason; it is for ended
sessions.

**Size budgets.** This adds 1.0 KB of gzipped scripts (the daily check, the update answer and five sentences in each
of four languages) and 25 bytes of styles. Main was at 159.3 of 160 KB and 10.99 of 11 KB, so
`tools/quality/budgets.json` moves learner scripts from 160 to 164 KB and learner styles from 11 to 11.5 KB (the styles
value PRs 95 and 98 also set). A trial merge of main with PRs 60, 94, 95, 96 and this change measured 162.6 KB and
11.01 KB; PR 98 adds a little more, so 163 KB would leave the batch no room. Before the first card stays at 117 of
120 KB.
