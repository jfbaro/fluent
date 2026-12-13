import { describe, expect, it } from 'vitest';
import type { MemoryState, ReviewRecord } from './db.ts';
import { estimateChange, periodStats } from './progress.ts';
import { dayKey } from './scheduler.ts';

const NOW = new Date('2026-12-12T18:00:00').getTime();
const mem = (state: 0 | 1 | 2 | 3, dueAt: number): MemoryState => ({
  stability: 3,
  difficulty: 5,
  dueAt: new Date(dueAt),
  lastReviewAt: new Date(dueAt - 86_400_000),
  state,
  scheduleStatus: '',
  cardId: 'x',
  reps: 1,
  lapses: 0,
  scheduledDays: 1,
  learningStep: 0
});
const rev = (
  cardId: string,
  grade: 1 | 3 | 4,
  at: number,
  before: MemoryState | null,
  early = false
): ReviewRecord => ({ cardId, grade, at, day: dayKey(at), before, early, durationMs: 1000 });

describe('progress', () => {
  it('counts the first due review per card per day for scheduled recall', () => {
    const at = NOW - 3_600_000;
    const reviews = [
      rev('a', 1, at, mem(2, at - 1000)),
      rev('a', 3, at + 60_000, mem(3, at)),
      rev('b', 3, at, mem(2, at - 1000)),
      rev('c', 4, at, null),
      rev('d', 3, at, mem(2, at + 5 * 86_400_000), true)
    ];
    const s = periodStats(reviews, '7', NOW, () => 'D');
    expect(s.recallTotal).toBe(2);
    expect(s.recallSuccess).toBe(1);
    expect(s.newCards).toBe(1);
    expect(s.reviews).toBe(5);
    expect(s.bars).toHaveLength(7);
    expect(s.bars.at(-1)!.value).toBe(5);
  });

  it('labels the 30-day chart weekly back from today, so the last two dates never touch (R11)', () => {
    const bars = periodStats([], '30', NOW, () => 'D').bars;
    const labelled = bars.flatMap((b, i) => (b.label ? [i] : []));
    expect(labelled.at(-1)).toBe(29);
    for (let k = 1; k < labelled.length; k++) expect(labelled[k]! - labelled[k - 1]!).toBe(7);
  });

  it('compares the estimate with the snapshot nearest to 30 days ago', () => {
    const snaps = [
      { day: dayKey(NOW - 40 * 86_400_000), estimate: 100, studied: 120 },
      { day: dayKey(NOW - 30 * 86_400_000), estimate: 409.4, studied: 470 },
      { day: dayKey(NOW - 2 * 86_400_000), estimate: 420, studied: 478 }
    ];
    expect(estimateChange(snaps, 427.2, NOW)).toEqual({ delta: 18, days: 30 });
    expect(estimateChange([], 10, NOW)).toBeNull();
  });
});
