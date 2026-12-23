# 0518 A checkpoint keeps every miss, and the first answers of each sampled day

**Accepted** on 22 December 2026. Amends [0233](0233-phone-checkpoints.md). Replaced by [0590](0590-a-checkpoint-keeps-every-answer.md): a checkpoint now keeps every answer, because late Undos could still bring a folded day back into Listen's sample. Found by the 12-hour property soak of
21 and 22 December (seed 1916569356) and confirmed with a late Undo (R513).

**Why.** Under 0233 a checkpoint keeps one miss per card, the last, and the first answer that counts on each of the
card's last five rated days. A change that arrives after the checkpoint can take either back: an Undo made on a phone
that stays offline for more than 35 days, or a rating of the same card in the same millisecond. The answer before it
was already folded away. Listen then lost the card's earlier miss, or ranked the card by a later answer of that day
than the one the full history gives, in Listen's order and Progress's hardest cards. The schedule, Undo, level and
every other register were never affected. The property that checks late Undos compared only the schedule, level and
recent answers, so it could not see this.

**Decision.**

- A checkpoint keeps every miss of every card, at any age.
- On each of a card's last five rated days it keeps the first 21 answers that count, not only the first: late Undos
  can take back at most 20 answers of a card (0233), so a first answer is always left. A day with 45 answers still
  folds the ones between its first 21 and the card's last 21.
- Everything else 0233 keeps stays as it is: first answers, answers of the last 35 days, the last 21 answers of each
  card, every Undo and the latest value of each other item.
- The late-Undo property now compares everything the app reads, Listen's misses included.
- One case is left: late Undos that take back every answer of a sampled day bring the sixth day into the sample, and
  its first answer survives only among the card's last 21 answers. That needs more than 21 answers of one card in six
  days, all of one day taken back from a phone offline for more than 35 days.
- The checkpoint format does not change. Only the choice of positions does, and phones and the store share it
  (`packages/shared/src/checkpoint.ts`).

**Releases side by side.** The store accepts a checkpoint only when its positions equal its own choice. A phone on an
earlier release, or a store rolled back to one, offers or expects the other choice, gets a refusal and keeps saving
as before: the phone sends a checkpoint on its own, after the save, and ignores a refusal. Only folding waits until
both sides run the same rule. A checkpoint already folded by the earlier rule stays as it is, and a store rolled back
after folding with this rule loses nothing the earlier rule kept. Tests: `tests/properties/progress-rules.test.ts` and
`tools/quality/progress-sync-server.test.mjs`, with the earlier rule in `tests/support/checkpoint-before-513.ts`.

**Cost.** For a learner with three years of study, 8,000 cards and 113,129 answers (11,740 misses), a checkpoint
keeps 107,765 answers instead of 106,388: 37.6 MB instead of 37.1 MB, 1.3% more. The sampled days add nothing there,
since a card rarely gets more than one answer a day. The fold test now answers its card once a day, as learners do,
instead of 40 times in one day, and the 0233 unit test's day of 45 answers keeps its first 21 as well.
