import { expect, it } from 'vitest';
import { buildCheckpoint } from './checkpoint.ts';
import type { ProgressChange, ReviewChange } from './progress-sync.ts';

const review = (at: number): ReviewChange => ({
  k: 'review',
  card: 'one',
  at,
  day: String(at).padStart(3, '0'),
  grade: at === 3 ? 1 : 3,
  ms: 1,
  early: false,
  before: null,
  after: { s: 1, d: 1, due: at, last: at, st: 1, ss: 'learning', reps: 1, lapses: 0, sd: 1, ls: 1 }
});
function retained(changes: ProgressChange[]) {
  const { keep } = buildCheckpoint({ base: 1, upTo: 2, id: 'next', changes, since: 100 });
  return keep.map((i) => changes[i]!);
}
it('keeps every answer an Undo has not taken back, and every Undo, across a second fold (0590)', () => {
  const old = Array.from({ length: 50 }, (_, i) => review(i + 1));
  const recent = Array.from({ length: 30 }, (_, i) => review(i + 100));
  const undo = { k: 'undo', card: 'one', at: 49 } as const;
  const first = retained([...old, undo, ...recent]);
  expect(first).toEqual([...old.filter((r) => r.at !== 49), undo, ...recent]);
  expect(retained([...first, review(49), review(50)])).toEqual(first);
  // A day with 45 answers keeps all of them: late Undos can bring any of the card's days back into Listen's sample
  const manyOnOneDay = old.slice(5).map((r) => ({ ...r, day: '006' }));
  expect(retained([...old.slice(0, 5), ...manyOnOneDay])).toEqual([...old.slice(0, 5), ...manyOnOneDay]);
});
it('a deleted expression cannot return and newer choices survive in either order', () => {
  const changes: ProgressChange[] = [
    { k: 'personal', id: 'u-1', at: 1, item: null },
    { k: 'hide', card: 'c', at: 3, hidden: false },
    { k: 'setting', key: 'newPerDay', at: 2, value: 5 },
    { k: 'snapshot', day: '2026-12-01', at: 3, estimate: 10, studied: 1 }
  ];
  const older: ProgressChange[] = [
    {
      k: 'personal',
      id: 'u-1',
      at: 2,
      item: { term: 'x', meaning: 'y', note: 'z', createdAt: 2, private: true, status: 'private' }
    },
    { k: 'hide', card: 'c', at: 1, hidden: true },
    { k: 'setting', key: 'newPerDay', at: 1, value: 10 },
    { k: 'snapshot', day: '2026-12-01', at: 2, estimate: 3, studied: 1 }
  ];
  expect(retained([...changes, ...older])).toEqual(changes);
  expect(retained([...older, ...changes])).toEqual(changes);
});
