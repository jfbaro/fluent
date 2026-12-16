# 0143 The deploy check starts its test learner afresh and proves the save to the account

**Status.** Accepted. Recorded on 15 December 2026, at the owner's request. Amends
[0063](0063-staging-before-production.md) (what the outside check does at each deploy) and follows
[0114](0114-progress-is-kept-in-the-learners-account.md) (what a test learner saves to its account).

**Context.** Staging's test learner (`site-check@example.com`) signs in at every deploy as a phone that has never seen
the account ([0063](0063-staging-before-production.md), R81). Since progress is saved to the account (0114), the two
answers it gives in a check reach the server: a phone saves when it is back online and when it leaves the screen, and
the check does both. The next check's phone then takes those answers back right after sign-in, before its first card.
Two answers a deploy make ten after five deploys, which is the day's whole new-card limit, and the sixth check meets
"Nothing to study yet" instead of a card and fails at "studies a card", after the deploy had already published. Staging
has seen ten deploys in a day (13 December), so it would have happened.

It was found before it happened, by signing one test learner in again and again on a local Worker: the sixth sign-in
found no card (R162). The same look showed a second gap: the check never touched the route that saves progress, so a
site whose migration had not run, or whose Worker had no such route, would have passed it.

**Decision.**

- **Each check starts with nothing saved.** Before the test learner signs in, the check deletes the batches that
  learner saved at the deploys before (`clearSavedProgress`, beside `clearCodeLimits`, in
  `tools/release/check-account.mjs`). Only that learner's rows go, in the site's own database, the way they go with an
  account. Every other account keeps its progress, and the account's log stays append-only for the app and the Worker:
  only the deploy tool does this, for the test learner, on staging. The learner itself stays.
- **A check proves the save on the live site.** After "studies a card" the learner opens Settings › Account and taps
  **Save now**. The check requires the site's answer to be 200 and the phone to say "Your progress is saved in your
  account." That proves what no test on a local Worker can: the table, the route and the address of the site that is
  live. The check goes back to Study whatever happened, so the step after it (reload with no network) starts where it
  always did, and one failure is reported once.
- **Every site asks the route with nobody signed in.** On staging and on production, the check sends the route an empty
  request with the page's own Origin and expects 401. The Worker asks who is calling before it reads anything, so this
  writes nothing. A 404 would mean that release has no such route. It is the only look at progress saving that
  production gets, because no test account exists there (0063).

**Not chosen.**

- Switching the test learner's automatic saving off: the check would no longer meet what a new phone meets, nor prove
  the save, which is what it is for.
- Raising the test learner's daily limit: it hides the symptom, and the history it restores grows with every deploy.
- A new test learner for each deploy: an administrator has to invite each one, and the accounts would pile up.
- Reading the site's database to confirm the save: another remote query at every deploy. The site's answer and the
  phone's own message already say it.
- Checking as a learner on production: there is no test account there, and none is added for this.

**Consequences.**

- Two more steps in the output, 13 in all on a site with a test learner, and about three more seconds. Clearing the
  saved progress is one more call to the site's database at the start of the learner's part, about a second.
- Staging's test learner keeps the batches of one check between deploys, never more.
- In CI the same check runs against the local Worker with a new learner each time (`quality.yml`), so the two new steps
  run on every pull request. What CI cannot show is the live site: the first staging deploy after this is the first
  time the save is proved on Cloudflare.
- Test: `tools/release/check-account.test.mjs` (R162). The steps themselves are proved by running the check: it passes,
  and with the progress table missing from the Worker's database (a migration that never ran) it fails at the save and
  nowhere else.
