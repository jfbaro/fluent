# 0141 A failed save to the account reaches Admin › Health

**Status.** Accepted. Recorded on 15 December 2026, at the owner's request. Amends
[0116](0116-faults-reach-admin-health.md) (a new kind of fault and a new column in Health) and
[0114](0114-progress-is-kept-in-the-learners-account.md) (the sync engine may tell its app why a round failed; saving
stays independent of it).

**Context.** Progress in the account (0114) is the only copy a learner has once the phone is lost, so the owner has to
see when it does not work, before a learner says so. A failed round showed only to the learner (a line in Settings ›
Account & backup and a message) and as a warning in the browser's console. Nothing told the owner that the Worker
refused batches, that D1 was past a daily limit (on the Free plan a query past its limit fails until midnight UTC),
that a phone was too full to store what it pulled, or that a release and the Worker disagreed. The owner's rule from
the start is that saving must not depend on observability.

**Decision.**

- **A fault of kind `sync`.** A round of Save progress to the cloud that fails is recorded as a fault (0116: its kind,
  the error's one-word name, a one-word place, the release and a count) in every case but two: the phone is offline, or
  the session has ended. Both are normal states the learner already sees in Settings.
- **The place says why, in a word of ours:**
  - `refused`: the Worker said the batch is not valid, too big or not found, so the release and the Worker disagree;
  - `limit`: too many uploads today (the Worker's limit of 400 a day for an account, or its rate limit);
  - `server`: the Worker or D1 failed (a 5xx answer);
  - `network`: the request failed three rounds in a row while the phone was online. One or two are a bad connection,
    which phones have all the time; the third is news, and says so once until a round works again;
  - `local`: the phone could not read or write its own data in the round. The error's name goes with it, such as
    `QuotaExceededError` for a full phone.

  The Worker's message and an error's text are never kept (0069, 0116).
- **Admin › Health.** A new problem column, **Failed cloud saves**, in the tables of releases and of browsers and
  systems, and a kind of fault, **Failed cloud save**, with its reason in the Where column. It is a column of its own,
  not part of Failed saves: that one means a rating, hide or Undo the phone could not store, and mixing the two would
  hide which of them is failing. The Worker counts it from `usage_days` like the others; nothing is stored for it.
- **The engine stays independent.** `progress-sync.ts` does not import the usage code. The app gives its engine an
  optional `fault(why, err)`; the one it gives records the fault. The engine calls it inside a `try`, never waits for
  it, and passes the error only when it came from the phone itself. Nothing in the engine reads usage statistics, fault
  details or the owner's switch, so with statistics off, fault details switched off in Admin, or usage broken, saving
  works as before. A test runs the same failure with the owner told, with no one told and with telling that throws, and
  the phone ends in the same state.

**Not chosen.**

- Putting it under Failed saves: see above.
- Reporting every failed request: a phone on a train fails dozens a day, and Health would show the weather.
- A counter in the usage statistics: a counter says how many, a fault says why.
- Counting the Worker's 4xx and 5xx answers on the server: Workers Logs keep one request in ten (0116), and what the
  phone saw is what matters, including the rounds that never reached the Worker.

**Consequences.**

- Size: nothing worth a budget. The first-card scripts stay at 126.9 of 127.5 KB gzipped and all learner scripts at
  182.0 of 182.5 KB (the engine loads after the first card, and the app's hook is one line); the admin goes from 48.4
  to 48.6 of 50 KB.
- Privacy: nothing new leaves the phone: a kind, a word, a one-word error name, a release and a count. The privacy
  page already says so.
- The first `sync` fault of a phone and day is stored at once like any other (0116), and the day uploads within the
  hour. How to read it: [`docs/operations/health.md`](../operations/health.md).
- Tests: `progress-sync.test.ts` (each reason, the third network failure once, the phone's own error, silence for
  offline and signed out, the same saving whatever the hook does), `worker/src/health.test.ts` (its own problem),
  `usage.test.ts` (the Worker keeps a one-word place and drops anything else) and `usage.spec.ts` (a refused save from
  the phone to the Health page, with no message on the way).
