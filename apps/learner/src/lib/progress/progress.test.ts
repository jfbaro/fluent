import { describe, expect, it, vi } from 'vitest';
import type { CardState, MemoryState, ReviewRecord } from '../storage/db.ts';
import { dueForecast, estimateChange, periodStats, reportHistory, studyTime } from './progress.ts';
import { dayKey } from '../local-day.ts';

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
  it('keeps the hardest expressions from the full history and only the last 30 days for Activity', () => {
    const start = new Date('2026-11-13T00:00:00').getTime();
    const recent = rev('recent', 3, start, null);
    const older = rev('older', 1, start - 1, null);
    const hidden = rev('hidden', 1, start - 1, null);
    const report = reportHistory([recent, older, hidden], NOW, (id) => id !== 'hidden');
    expect(report.recent).toEqual([recent]);
    expect(report.hard.map((r) => r.cardId)).toEqual(['older']);
    expect(reportHistory([older], NOW, () => true)).toMatchObject({ hasReviews: true, recent: [] });
    expect(reportHistory([], NOW, () => true)).toEqual({ hasReviews: false, recent: [], hard: [] });
  });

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

  it('compares with the nearest study day even after a long break (R450)', () => {
    const old = { day: '2026-09-20', estimate: 100, studied: 150 };
    const recent = { day: '2026-11-13', estimate: 409.4, studied: 470 };
    const today = { ...recent, day: dayKey(NOW) };
    const future = { ...recent, day: '2026-12-13' };
    const history = [today, old, future, recent];
    expect(estimateChange(history, 427.2, NOW)).toEqual({ delta: 18, days: 29 });
    expect(estimateChange([today, future], 427.2, NOW)).toBeNull();
    const tied = { ...old, day: '2026-11-11' };
    for (const pair of [
      [recent, tied],
      [tied, recent]
    ]) {
      expect(estimateChange(pair, 427.2, NOW)).toEqual({ delta: 327, days: 31 });
    }
  });

  it('counts a rating from another time zone on this phone’s calendar in every period (R451)', () => {
    // The other phone had already reached the next day when the learner missed this card.
    const first = { ...rev('a', 1, NOW - 3_600_000, mem(2, NOW)), day: '2026-12-13' };
    const later = rev('a', 3, NOW, mem(2, NOW));
    const reviews = [later, first];
    for (const period of ['7', '30', 'today'] as const) {
      const stats = periodStats(reviews, period, NOW, () => '');
      expect(stats.bars.reduce((n, b) => n + b.value, 0)).toBe(2);
      expect(stats).toMatchObject({ reviews: 2, studyDays: 1, recallTotal: 1, recallSuccess: 0 });
    }
    expect(reviews[0]).toBe(later);
    expect(first.day).toBe('2026-12-13');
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

  it('keeps the first hour of the week and month when today starts at 1 am (R456)', () => {
    vi.stubEnv('TZ', 'America/Santiago');
    try {
      // The clock skips midnight on 6 September, but both earlier days began at midnight.
      const now = new Date(2026, 8, 6, 12).getTime();
      const week = rev('a', 3, new Date(2026, 7, 31, 0, 15).getTime(), null);
      const month = rev('b', 3, new Date(2026, 7, 8, 0, 15).getTime(), null);
      const { recent } = reportHistory([month, week], now, () => true);
      for (const period of ['7', '30'] as const) {
        const stats = periodStats(recent, period, now, () => '');
        expect(stats.bars[0]!.value).toBe(1);
        expect(stats.reviews).toBe(period === '7' ? 1 : 2);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('time and days studied, and what comes up (decision 0065)', () => {
  const MIN = 60_000;

  it('counts the time from one rating to the next, at most two minutes a card, and a new sitting by its own card', () => {
    const t = NOW - 3 * 3_600_000;
    const reviews = [
      rev('a', 3, t, null),
      rev('b', 3, t + 20_000, null),
      rev('c', 1, t + 20_000 + 4 * MIN, null), // left on screen: two minutes count
      { ...rev('d', 3, t + 2 * 3_600_000, null), durationMs: 7000 } // a later sitting
    ];
    // The first card of a sitting counts its own 1 s; then 20 s, 2 min, and 7 s.
    expect(studyTime(reviews)).toBe(1000 + 20_000 + 120_000 + 7000);
    const today = periodStats(reviews, 'today', NOW, () => '');
    expect(today.studyMs).toBe(148_000);
    expect(today).toMatchObject({ studyDays: 1, days: 1 });
  });

  it('counts the days with a rating in the period', () => {
    const reviews = [0, 1, 1, 3, 9].map((d, i) => rev(`c${i}`, 3, NOW - d * 86_400_000 - 3_600_000, null));
    expect(periodStats(reviews, '7', NOW, () => '')).toMatchObject({ studyDays: 3, days: 7 });
    expect(periodStats(reviews, '30', NOW, () => '')).toMatchObject({ studyDays: 4, days: 30 });
  });

  it('forecasts reviews due on each of the seven days after today; today and overdue ones are left out (decision 0104)', () => {
    const day = 86_400_000;
    const state = (id: string, memory: MemoryState | null, hidden = false): CardState => ({
      id,
      memory,
      hidden,
      updatedAt: 0
    });
    const states = [
      state('overdue', mem(2, NOW - 3 * day)),
      state('today', mem(2, NOW + 3_600_000)),
      state('step', mem(1, NOW + 10 * MIN)),
      state('tomorrow', mem(2, NOW + day)),
      state('in6', mem(2, NOW + 6 * day)),
      state('in7', mem(2, NOW + 7 * day)),
      state('in8', mem(2, NOW + 8 * day)),
      state('new', mem(0, NOW + day)),
      state('hidden', mem(2, NOW + day), true),
      state('unseen', null)
    ];
    const bars = dueForecast(states, NOW, (d) => String(d.getDate()));
    expect(bars.map((b) => b.value)).toEqual([1, 0, 0, 0, 0, 1, 1]);
    expect(bars[0]!.label).toBe(String(new Date(NOW + day).getDate()));
  });

  it('shows the same days, in the same order, as the 7-day chart of reviews done (decision 0104)', () => {
    const weekday = (d: Date) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]!;
    const done = periodStats([], '7', NOW, weekday).bars.map((b) => b.label);
    const coming = dueForecast([], NOW, weekday).map((b) => b.label);
    expect(coming).toEqual(done);
    expect(done.at(-1)).toBe(weekday(new Date(NOW)));
  });
});

it('labels the last real peak independently of the scale in hourly and monthly charts', async () => {
  const { chartPeak } = await import('./progress.ts');
  for (const count of [24, 30])
    for (const peak of [0, 1, 2, 3, 4, 8]) {
      const values = Array<number>(count).fill(0);
      values[2] = values[count - 3] = peak;
      expect(chartPeak(values)).toEqual({ scale: Math.max(4, peak), index: peak ? count - 3 : -1 });
    }
});
