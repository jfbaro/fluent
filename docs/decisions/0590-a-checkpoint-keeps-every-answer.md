# 0590 A checkpoint keeps every answer

**Accepted** on 23 December 2026. Amends [0233](0233-phone-checkpoints.md) and replaces the choice of answers in
[0518](0518-checkpoints-keep-every-miss.md). Found by the 12-hour property soak of 22 and 23 December on generation 37
(seed 1657475039, rounds 4 and 6) and rebuilt as a fixed case (R590).

**Why.** Listen and Progress read each card's last five rated days and count the days whose first answer that counts
was a miss. A checkpoint kept, of an old card, its first answer, every miss, the first 21 answers of its last five rated
days and its last 21 answers. Late Undos can take back every answer of a card's newest days, up to 20 per card (0233),
and an older day then joins the five. Its first answer could already be folded away, so the miss after it became the
day's first: Listen counted one miss more than the full history (3 instead of 2 in the soak). 0518 had named this case
as left, and it was wider than 0518 said: any day the Undos empty opens it, not only a sixth day with 21 answers.
Choosing answers was the cause of R513 too: each rule left a reading it could not foresee.

**Decision.**

- A checkpoint keeps every answer that no Undo has taken back, and every Undo. It still drops a value replaced by a
  newer one of the same item (a setting, a hidden card, a personal expression, a snapshot, an answer saved twice) and
  an answer whose Undo it keeps. Study, Listen and Progress therefore read the whole history, whatever arrives late.
- The code that chose which answers to keep is gone (`packages/shared/src/checkpoint.ts`).
- A release says it builds checkpoints this way by sending format 5 (`FOLDS_EVERY_ANSWER`). The store offers a
  checkpoint only to such a release.

**What a checkpoint is still for.** It replaces many old batches with one part per card and one per other item, so a
store keeps few rows, a new phone reads the account in pages of 1 MB in name order, and an interrupted read goes on
where it stopped (0233, 0574). It drops every replaced value, which for settings, hidden cards and snapshots is most of
them, and the answers Undo took back. It verifies every position against the saved rows before anything is replaced,
so a phone can never make the store lose a saved change.

**Older releases and stores.**

- A release before this one (generation 40 and earlier) sends format 4 or less. It is offered nothing to fold, so it
  never builds a selection the store would refuse, and never repeats one. It still reads every checkpoint page.
- A checkpoint built by an earlier rule, from a proposal in flight during the deploy, is refused once and changes
  nothing. The phone saves as before (0518).
- A store that already folded under 0233 or 0518 goes on: what those folds dropped stays dropped, and every fold from
  now on keeps everything it is given.
- The checkpoint format does not change, so every release reads what this one folds.

**Cost.** For a learner of three years with 8,000 cards and 97,428 answers (12,983 misses), a checkpoint keeps every
answer instead of 93,483: 4.2% more. 0518 measured 95% kept on its own history of the same length, so answers were
never most of what folding saved.

A heavy learner, an hour a day for three years (328,500 answers on 21,900 cards, five setting changes a day, one sync
at the end of each day), through the real sync code:

| | Rule of 0518 | Every answer | Limit |
| --- | --- | --- | --- |
| Checkpoint parts in the store | 50.4 MB in 10,045 rows | 64.3 MB in 10,045 rows | 10 GB a store |
| Largest part | 13.7 KB | 51.5 KB | 2 MB a row |
| Largest proposal a phone sends | 10.2 KB | 13.5 KB | 280 KB a request |
| Slowest sync, folding included, on a busy Mac | 138 ms | 53 ms | |
| A new phone's first sync | 122 answers of at most 1 MB, 119 MB | 136 answers of at most 1 MB, 133 MB | 1 MB an answer |

For such a learner the parts grow by 28% and a new phone reads 12% more, because the old answers of cards studied on many
days are what the earlier rule folded most. Every figure stays far inside its limit. The 68.7 MB of batches not yet
folded in both columns come from this test's one sync a day; a phone in use syncs every few minutes and folds them. The
count of rows read and written per action does not change: a part is still one row.

**How it was checked.** The rebuilt case fails with the rule of 0518 and passes now
(`tests/properties/progress-rules.test.ts`, R590), and the properties of 0233 and 0518 pass with every reader compared.
The server tests prove that a release before format 5 gets no offer, that the rules of 0233 and 0518 are refused, and
that every release still reads what the store folds. The earlier rules stay as test copies
(`tests/support/checkpoint-before-513.ts` and `checkpoint-before-590.ts`).
