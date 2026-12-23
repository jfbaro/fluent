# 0574 A phone's cursor also names when its last batch was saved

Accepted on 23 December 2026. Amends [0114](0114-progress-is-kept-in-the-learners-account.md),
[0233](0233-phone-checkpoints.md) and [0381](0381-cursor-behind-the-checkpoint.md). Fixes R570, which a 12-hour run of the property tests of
[0380](0380-property-tests.md) found. Nothing changes on the phone, on screen or for whoever restores a store.

**Context.** A phone tells the store the number and id of the last batch it has (0114). Another id under that number
means a restore lost batches, so the phone sends its whole history again and reads from the start. The same id was
taken as proof that everything before it is the same too. It is not, in one story:

1. Phone A's rating is batch 1. Phone B's rating is batch 2, but the answer to B is lost, so B keeps the batch to
   send again. Phone C reads both and is at batch 2.
2. The store goes back to a backup from before both.
3. On phone A the learner takes the rating back with Undo. A finds its batch gone, starts over and saves as batch 1.
4. Phone B sends the same batch again, as it should. It is batch 2 again, with the same id.
5. Phone C is at batch 2 with that id. The store takes it as up to date, and C never hears of the Undo.

No rating is lost, but C shows one that the learner took back, for good.

**Decision.**

- The store gives a phone its **place**: the id of the last batch it has and the time the store saved that batch
  (`placeAt` in `worker/src/progress/checkpoint.ts`). A batch sent again after a restore is saved at another time, so
  its place is another one and phone C starts over, as every other phone does after a restore.
- The same time and id mean the same saving, and what came before it is then the same as well. Batches moved from D1
  (0234) keep their time, so a move that is done again gives the same places.
- The checkpoint and the table of folded batches keep the place in the column that held the id, so a cursor behind the
  checkpoint gets the same check.
- A checkpoint read in pages has the same weakness: the page named the checkpoint only by its number. It names the
  place too. A page of another checkpoint, or from before this decision, is read again from its start.

**Phones on older releases** need no update. They keep what the store answers as `cursorId` and `page` and send it back
as it came, so they get the new check as well. A phone that still has only the id from before is accepted once, checked
as it was until now, and every answer brings it the whole place, also when there is nothing new to read. If a store was restored
before this release, a phone that already missed something then is not found by it.

**Cost.** 14 more bytes in a request, an answer and each folded batch, about 50 KB a year for a learner who saves 10
times a day. The check reads the same one row. No migration: the time was already saved with each batch, and no store has
folded any yet (the first can on 19 January 2027, see 0381).

**Not chosen.**

- A number for each restore, raised by whoever restores: one more step to forget at the worst moment.
- A sum over all batches so far, checked with the cursor: the strongest proof, but it needs a new column, and a phone
  that builds or checks it needs an update.
- Making the store refuse a batch sent again after a restore: the phone would have to send it under a new id, which only
  a new release could do, and until then the learner's answer would wait.

**Tests.** `tools/quality/progress-sync-devices.test.mjs` plays the story with real phones and the real store (R570).
`tools/quality/progress-sync-server.test.mjs` checks the answers one by one: the same batch saved at another time, the
id alone, a cursor behind the checkpoint and a page of another checkpoint. The property that found it runs in every
`npm test`.
