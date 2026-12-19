/**
 * Which of two progress changes wins (decision 0115), the same on every phone and on the server.
 */
import type { PersonalChange, ProgressChange } from './progress-sync.ts';
/** Where a change waits in the meta store, after PENDING: one place per thing it changes */
export function keyOf(change: ProgressChange): string {
  switch (change.k) {
    case 'review':
    case 'undo':
      return `${change.k}:${change.card}@${change.at}`;
    case 'hide':
      return `hide:${change.card}`;
    case 'personal':
      return `personal:${change.id}`;
    case 'snapshot':
      return `snapshot:${change.day}`;
    case 'setting':
      return `setting:${change.key}`;
  }
}

/** Of two changes to the same thing, the one every phone keeps: the later, and on a tie the larger as JSON (0115) */
export function later<T extends { at: number }>(a: T, b: T): T {
  return b.at > a.at || (b.at === a.at && JSON.stringify(b) > JSON.stringify(a)) ? b : a;
}

/** A personal expression's latest change; a deletion is final */
export function laterPersonal(a: PersonalChange, b: PersonalChange): PersonalChange {
  if (!a.item !== !b.item) return a.item ? b : a;
  return later(a, b);
}
