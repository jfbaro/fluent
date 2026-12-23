# 0115 One rule for progress conflicts

**Current scope.** The merge rules survive. The phone selects retained history in
[0233](0233-phone-checkpoints.md). The store checks the proposal and removes only covered batches under
[0234](0234-learner-store.md). [0550](0550-hide-question-follows-the-account.md) raises the format to 3: a release
that would refuse a change is shown its batch as a newer one and waits for its update.
[0551](0551-study-pronunciation-and-listen-follow-the-account.md) raises it to 4.

**Status.** Accepted. Recorded on 15 December 2026, with [0114](0114-progress-is-kept-in-the-learners-account.md).

**Context.** A learner may use more than one phone, and a phone may send late, twice, out of order or after a long
time offline. The owner asked that conflicts be settled by the simplest rule that is easy to build, to understand and
to maintain. The first design replayed every answer through the scheduler and checked a hash of each card's chain; it
worked, but nobody could hold it in their head, and it depended on every phone running the same scheduler version.

**Decision.** One rule, in a sentence a learner could say: **an answer is kept once and never changed, and for
everything else the most recent change wins.** So every phone that has the same changes has the same progress,
whatever order the changes arrived in and however often.

- **Answers.** An answer is identified by its card and its time. Received again, it is kept once. It is never edited
  or overwritten. Undo takes an answer out for good: the undo is kept, and the answer never counts again on any phone,
  even if a phone that still had it sends it later.
- **A card's schedule** is the memory saved with its most recent remaining answer. No phone works a schedule out from
  other phones' answers; each answer carries the memory it produced (and the one it started from, so Progress counts
  the same everywhere). An undo that removes the most recent answer brings back the one before it.
- **Time.** A phone never saves an answer earlier than its card's latest one it holds, even if its clock is behind, so
  the answer the learner just gave is the card's latest on that phone and keeps its schedule through the next merge.
- **Hidden cards, expressions the learner added, Progress estimates and the four study settings:** each is its own
  thing and the most recent change to it wins, a tie going to the larger as JSON, so it is the same on every phone.
  A hide and a show are changes to the same thing. A phone keeps a study setting it chose later than the one that
  arrives.
- **Deleted stays deleted.** A deleted expression is a change like any other and is the latest, so it is gone from
  every phone, and cards of an expression that no longer exists are not shown.
- **Format.** A batch is `{ id, changes }`; a change is a review, undo, hide, personal expression, snapshot or setting
  (`packages/shared/src/progress-sync.ts`). The Worker checks each change's shape and ranges, and refuses a whole
  request with a bad one, so a phone keeps what it holds and a fixed release sends it again. A batch holds up to 400
  changes and 64 KB; a request sends up to 4 batches (280 KB) and receives up to 100 batches (about 1 MB), more
  with another round. `PROGRESS_FORMAT` is 1: a phone stops at a batch in a newer format and waits for an update, and
  nothing after it is merged.
- **Order on the phone.** A merge writes in chunks of 40 cards, each in one IndexedDB transaction that also reads what
  it changes, so a rating given meanwhile is never overwritten and never waits long. The cursor moves past a batch
  only after everything in it is on disk: a merge cut short is done again with the same result.

**Considered.** Replaying the answers through the scheduler after every merge (slow on a phone and on the Worker, and
two scheduler versions would disagree); a hash of each card's chain and compare-and-swap on writes (correct, and too
much to reason about); per-field timestamps and vector clocks for answers (an answer never changes, so there is
nothing to order); merging on the Worker (the one place that would need to be perfect, and the one place the learner
cannot see).

**Consequences.**

- Known limits: two phones that answer the same card in the same millisecond keep one answer; a card answered on two
  phones at once keeps both answers in its history and Progress, but its schedule follows the later one; an answer
  given before this decision whose result cannot be known (its card is gone, or its clock jumped) stays on its phone;
  a clock more than a few minutes off orders concurrent answers by that clock.
- Tests: `tools/quality/progress-sync-devices.test.mjs` runs two and three phones with random study, lost answers,
  repeated sends, closed apps, undone answers and a restored server, and requires every phone to end as a new phone
  that only downloads does. Nine errors planted in the merge on purpose (undo ignored, no de-duplication, the first
  answer winning, a remote hide always winning, a deletion that is not final, no time bump, an undo that restores the
  old memory, a wrong chain, an undone answer added again) are each caught.
- A change to this rule or to the format is a new decision, and a format change raises `PROGRESS_FORMAT`.
