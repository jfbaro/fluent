import { describe, expect, it } from 'vitest';
import { hardest } from './difficulty.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 13, 12);
const dayKey = (n: number) => new Date(T0 - n * DAY).toISOString().slice(0, 10);

/** First grades per rated day, newest first: [1, 3] is a miss today and a success yesterday */
function history(cards: Record<string, (1 | 3)[]>) {
  let id = 0;
  return Object.entries(cards).flatMap(([cardId, grades]) =>
    grades.map((grade, daysAgo) => ({ id: ++id, cardId, grade, day: dayKey(daysAgo), at: T0 - daysAgo * DAY }))
  );
}

describe('the hardest cards for Progress', () => {
  it('lists cards with a recent miss, hardest first, up to the count asked', () => {
    // Missed share: b 2 of 3, d 3 of 5, e 1 of 2, a 1 of 3; c was never missed.
    const rows = history({ a: [1, 3, 3], b: [1, 1, 3], c: [3, 3], d: [1, 1, 1, 3, 3], e: [3, 1] });
    expect(hardest(rows, () => true, 3).map((d) => d.cardId)).toEqual(['b', 'd', 'e']);
    expect(hardest(rows, () => true, 10).map((d) => d.cardId)).toEqual(['b', 'd', 'e', 'a']);
  });

  it('says how many of the sampled days were missed, and leaves out what is not eligible', () => {
    const rows = history({ a: [1, 3, 3], 'u-1': [1, 1] });
    expect(hardest(rows, (id) => id !== 'u-1', 5)).toEqual([{ cardId: 'a', misses: 1, days: 3, lastMiss: T0 }]);
  });

  it('looks up each included card once, even after years of study', () => {
    const rows = history({ a: Array(730).fill(1), b: [3, 1], c: [1, 1] });
    const checked: string[] = [];
    const list = hardest(
      rows,
      (id) => {
        if (id === 'c') return false;
        checked.push(id);
        return true;
      },
      5
    );
    expect(checked).toEqual(['a', 'b']);
    expect(list.map((d) => [d.cardId, d.misses, d.days])).toEqual([
      ['a', 5, 5],
      ['b', 1, 2]
    ]);
  });
});
