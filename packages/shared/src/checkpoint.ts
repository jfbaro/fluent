/**
 * Progress checkpoints (decisions 0233, 0381 and 0518): the phone folds an account's saved changes into one verified
 * summary that the learner's store checks before it replaces the batches behind it.
 */
import { keyOf, later, laterPersonal } from './progress-order.ts';
import { type ProgressChange, type ReviewChange, type CheckpointSource, type Checkpoint } from './progress-sync.ts';
import { UNDO_DEPTH, SAMPLE_DAYS } from './study-limits.ts';

/**
 * A checkpoint is a selection of immutable values already on this account. Positions
 * refer to the exact input for this pair of cursors, including the previous values of
 * the affected items. The phone chooses them. The store checks them before committing.
 */
export function buildCheckpoint(source: CheckpointSource): Checkpoint {
  const { base, upTo, id, changes, since } = source;
  const winners = new Map<string, ProgressChange>();
  for (const change of changes) {
    const key = keyOf(change);
    const was = winners.get(key);
    winners.set(
      key,
      !was ? change : was.k === 'personal' && change.k === 'personal' ? laterPersonal(was, change) : later(was, change)
    );
  }
  const keep = new Set<ProgressChange>();
  const cards = new Map<string, ReviewChange[]>();
  for (const change of winners.values()) {
    if (change.k !== 'review') keep.add(change);
    else if (!winners.has(keyOf({ k: 'undo', card: change.card, at: change.at }))) {
      const ratings = cards.get(change.card) ?? [];
      ratings.push(change);
      cards.set(change.card, ratings);
    }
  }
  for (const ratings of cards.values()) {
    ratings.sort((a, b) => a.at - b.at);
    keep.add(ratings[0]!);
    const days = new Map<string, ReviewChange[]>();
    for (const r of ratings) {
      // Every miss stays. A late Undo, or a late rating in the same millisecond, can take back the latest one, and
      // Listen then reads the miss before it (R513)
      if (r.at >= since || r.grade === 1) keep.add(r);
      if (r.grade !== 2) days.set(r.day, [...(days.get(r.day) ?? []), r]);
    }
    // Each of the last five rated days keeps its first answers that count, as many as late Undos can take back and
    // one more, so Listen and Progress still read the day's first answer left (R513)
    for (const day of [...days.keys()].sort().slice(-SAMPLE_DAYS))
      for (const r of days.get(day)!.slice(0, UNDO_DEPTH + 1)) keep.add(r);
    // The predecessor must be an actual answer, even if two phones studied concurrently.
    for (const r of ratings.slice(-UNDO_DEPTH - 1)) keep.add(r);
  }
  return { base, upTo, id, since, keep: changes.flatMap((change, i) => (keep.has(change) ? [i] : [])) };
}
