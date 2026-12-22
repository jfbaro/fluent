/**
 * The checkpoint rule before R513, kept for the tests: a phone or a store on an earlier release still applies it. It
 * keeps one miss per card, so the tests prove what that rule loses and that a store rolled back to it keeps all it
 * kept before (decision 0233, amended by 0518).
 */
import { keyOf, later, laterPersonal } from '../../packages/shared/src/progress-order.ts';
import {
  type ProgressChange,
  type ReviewChange,
  type CheckpointSource,
  type Checkpoint
} from '../../packages/shared/src/progress-sync.ts';
import { UNDO_DEPTH, SAMPLE_DAYS } from '../../packages/shared/src/study-limits.ts';

/**
 * A checkpoint is a selection of immutable values already on this account. Positions
 * refer to the exact input for this pair of cursors, including the previous values of
 * the affected items. The phone chooses them. The store checks them before committing.
 */
export function checkpointBefore513(source: CheckpointSource): Checkpoint {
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
    const days = new Map<string, ReviewChange>();
    let lastMiss: ReviewChange | undefined;
    for (const r of ratings) {
      if (r.at >= since) keep.add(r);
      if (r.grade === 1) lastMiss = r;
      if (r.grade !== 2 && !days.has(r.day)) days.set(r.day, r);
    }
    if (lastMiss) keep.add(lastMiss);
    for (const day of [...days.keys()].sort().slice(-SAMPLE_DAYS)) keep.add(days.get(day)!);
    // The predecessor must be an actual answer, even if two phones studied concurrently.
    for (const r of ratings.slice(-UNDO_DEPTH - 1)) keep.add(r);
  }
  return { base, upTo, id, since, keep: changes.flatMap((change, i) => (keep.has(change) ? [i] : [])) };
}
