/**
 * Progress checkpoints (decisions 0233 and 0590): the phone folds an account's saved changes into one verified summary
 * that the learner's store checks before it replaces the batches behind it.
 */
import { keyOf, later, laterPersonal } from './progress-order.ts';
import { type ProgressChange, type Checkpoint, type CheckpointSource } from './progress-sync.ts';

/**
 * A checkpoint is a selection of immutable values already on this account. Positions refer to the exact input for this
 * pair of cursors, including the previous values of the affected items. The phone chooses them and the store checks
 * them before committing.
 *
 * It keeps every answer a later Undo has not taken back, and the winning value of every other item: a setting, a hidden
 * card or a personal expression replaced by a newer one goes, and so does an answer with its Undo, which stays. What
 * Study, Listen and Progress read is therefore the whole history, whatever Undos arrive late (decision 0590).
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
  for (const change of winners.values())
    if (change.k !== 'review' || !winners.has(keyOf({ k: 'undo', card: change.card, at: change.at }))) keep.add(change);
  return { base, upTo, id, since, keep: changes.flatMap((change, i) => (keep.has(change) ? [i] : [])) };
}
