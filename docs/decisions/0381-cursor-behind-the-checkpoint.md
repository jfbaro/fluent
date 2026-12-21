# 0381 Check a phone's cursor behind the checkpoint too

Accepted on 20 December 2026. Amends [0114](0114-progress-is-kept-in-the-learners-account.md),
[0233](0233-phone-checkpoints.md) and [0234](0234-learner-store.md). Fixes R392, which the property tests of
[0380](0380-property-tests.md) found. Nothing changes on the phone or on screen.

A phone tells the store the number and id of the last batch it has (0114). Another id under that number means the
store lost batches, for example in a restore to an older backup, and the phone sends its whole history again. Until
now the store checked this only for a cursor at or after the checkpoint. Batches folded into the checkpoint (0233)
are deleted, so a cursor behind it was trusted without a check.

That loses progress in one story. A phone saves a batch and is put away. The store goes back to a backup from before
that batch. Other phones save again, and their batches take the same numbers. Five weeks later one of them folds
those batches into a checkpoint that passes the first phone's cursor. The first phone comes back, reads the
checkpoint and carries on. Its lost batch stays on that phone only: the other phones and a new phone never get it.

**Decision.**

- When the store folds batches into the checkpoint, it keeps the number and id of each one in a new table,
  `folded_batches`, in the same transaction that deletes them. It is version 3 of the learner store's own schema;
  D1 does not change.
- The store checks the batch under every cursor, wherever it is now: saved, folded or the checkpoint itself
  (`batchId` in `worker/src/progress/checkpoint.ts`). Another id, or none, gets the same `reset` answer as before,
  and the phone sends everything again (0114). A phone whose cursor matches reads the checkpoint as before.
- Staging's check account reset clears the new table with the others.

**Cost.** About 50 bytes per folded batch, kept for the life of the account: under 200 KB a year for a learner who
saves 10 times a day, a small part of what the folded batches held. The check still reads one row by its key.

A store that had folded batches before this change would have no ids for them, so a phone behind them would send
everything again once. No store has: progress was first saved on 15 December 2026, and a fold needs batches older
than 35 days, so the first one cannot happen before 19 January 2027.

**Not chosen.**

- Trusting a cursor behind the checkpoint, as before: it loses the batch in the story above.
- Sending everything again from every phone behind the checkpoint: always right, but every phone that comes back
  after five weeks would upload its whole history.
- A short hash in place of the id: it saves about half the bytes, and adds a hash and a collision argument.
- A fix on the phone: the phone cannot tell which batches the checkpoint holds without the store's ids.

**Tests.** `tools/quality/progress-sync-devices.test.mjs` plays the story with real phones and the real store
(R392). `tools/quality/progress-sync-server.test.mjs` checks both answers behind the checkpoint: the folded id reads
the checkpoint, another id starts over.
