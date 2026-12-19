import { describe, expect, it } from 'vitest';
import type { MemoryState, ReviewRecord } from '../storage/db.ts';
import {
  expectedSuccess,
  isFirstAnswer,
  LEVEL_RULES,
  levelAfterRating,
  levelFromHistory,
  outcomeOf,
  placing,
  rateFirstAnswer,
  shownBand,
  START_LEVEL,
  stepSize,
  type Band,
  type Level
} from './level.ts';

const NOW = new Date('2026-12-14T10:00:00Z').getTime();
const DAY = 86_400_000;
const MISSED = 1;
const KNEW = 3;

/** The level after first answers to cards of `bands`, one a minute, `knew(n)` saying which were known */
function answer(bands: Band[], knew: (n: number) => boolean, from: Level = START_LEVEL, start = NOW): Level[] {
  const trace: Level[] = [];
  let level = from;
  bands.forEach((band, n) => {
    level = rateFirstAnswer(level, band, knew(n) ? KNEW : MISSED, start + n * 60_000);
    trace.push(level);
  });
  return trace;
}

describe('the learner level (decision 0082)', () => {
  it('starts every learner at the top of the ladder, placing them with the first 10 answers', () => {
    expect(START_LEVEL).toEqual({ rating: 1750, cardsRated: 0, recalibrationRemaining: 0, lastCalibratedAt: null });
    expect(shownBand(START_LEVEL.rating)).toBe(4);
    expect(placing(START_LEVEL)).toBe(true);
    expect(placing({ ...START_LEVEL, cardsRated: 10 })).toBe(false);
  });

  it('uses the Elo chance of success, 1PL IRT on a 400-point logistic scale', () => {
    expect(expectedSuccess(1500, 1500)).toBe(0.5);
    expect(expectedSuccess(1900, 1500)).toBeCloseTo(10 / 11, 10);
    expect(expectedSuccess(1100, 1500)).toBeCloseTo(1 / 11, 10);
  });

  it('counts Knew it and Mastered as known, Missed it as not, and a Hard from elsewhere as half', () => {
    expect([1, 2, 3, 4].map((g) => outcomeOf(g as 1 | 2 | 3 | 4))).toEqual([0, 0.5, 1, 1]);
  });

  it('takes large steps while placing, smaller ones until 25 answers, then small steady ones', () => {
    const at = (cardsRated: number, recalibrationRemaining = 0) =>
      stepSize({ ...START_LEVEL, cardsRated, recalibrationRemaining });
    expect([0, 9, 10, 24, 25, 400].map((n) => at(n))).toEqual([160, 160, 64, 64, 32, 32]);
    expect(at(400, 3), 'a recalibration window').toBe(64);
    expect(at(3, 3), 'never smaller than placement').toBe(160);
  });

  it('moves the rating by K times the surprise and keeps it between 850 and 1950', () => {
    const missed = rateFirstAnswer(START_LEVEL, 4, MISSED, NOW);
    expect(missed.rating).toBe(1750 - 160 * 0.5);
    expect(missed).toMatchObject({ cardsRated: 1, lastCalibratedAt: NOW });
    const knew = rateFirstAnswer({ ...START_LEVEL, rating: 1940 }, 4, KNEW, NOW);
    expect(knew.rating).toBe(1950);
    const low = rateFirstAnswer({ ...START_LEVEL, rating: 860 }, 1, MISSED, NOW);
    expect(low.rating).toBe(850);
  });

  it('shows the level as the band its rating reaches', () => {
    expect([1950, 1625, 1624.9, 1375, 1374, 1125, 1124, 850].map(shownBand)).toEqual([4, 4, 3, 3, 2, 2, 1, 1]);
  });

  it('(b) drops fast from very difficult to difficult or medium when most first cards are missed', () => {
    // Placement draws mostly very difficult and difficult cards; this learner knows only the 4th and the 8th
    const bands: Band[] = [4, 4, 3, 4, 3, 4, 3, 3, 4, 3];
    const trace = answer(bands, (n) => n === 3 || n === 7);
    const after = trace.at(-1)!;
    expect(after.cardsRated).toBe(10);
    expect([2, 3]).toContain(shownBand(after.rating));
    expect(after.rating).toBeLessThan(LEVEL_RULES.shownFrom[4] - 150);
    expect(shownBand(trace[1]!.rating), 'already below very difficult after two misses').toBe(3);
    const allMissed = answer(bands, () => false).at(-1)!;
    expect(shownBand(allMissed.rating), 'missing all ten lands on medium').toBe(2);
  });

  it('(c) keeps a C2 executive at very difficult when they keep knowing those cards', () => {
    // Knows 4 in 5 very difficult cards: about what a rating near 1990 expects, above the scale's top
    const bands = Array.from({ length: 300 }, () => 4 as Band);
    const trace = answer(bands, (n) => n % 5 !== 4);
    expect(trace.every((level) => shownBand(level.rating) === 4)).toBe(true);
    expect(trace.at(-1)!.rating).toBeGreaterThan(1800);
  });

  it('(d) climbs faster in the five-card recalibration window a week after the last calibration', () => {
    const steady: Level = { rating: 1400, cardsRated: 60, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const knewAll = () => true;
    const sameWeek = answer([3, 3, 3, 3, 3], knewAll, steady, NOW + 6 * DAY).at(-1)!;
    const weekLater = answer([3, 3, 3, 3, 3, 3], knewAll, steady, NOW + 7 * DAY);
    expect(weekLater[0]).toMatchObject({ recalibrationRemaining: 4, lastCalibratedAt: NOW + 7 * DAY });
    expect(weekLater[4]!.recalibrationRemaining).toBe(0);
    expect(weekLater[4]!.rating - steady.rating, 'about twice the climb').toBeGreaterThan(
      1.8 * (sameWeek.rating - steady.rating)
    );
    expect(weekLater[5]!.rating - weekLater[4]!.rating, 'back to steady steps after five').toBeLessThan(
      32 * (1 - expectedSuccess(weekLater[4]!.rating, 1500)) + 1e-9
    );
    expect(sameWeek.lastCalibratedAt, 'no window within the week').toBe(NOW);
  });

  it('opens the next window only a week after the last one opened', () => {
    const steady: Level = { rating: 1400, cardsRated: 60, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const first = answer([3, 3, 3, 3, 3], () => true, steady, NOW + 7 * DAY).at(-1)!;
    const soon = rateFirstAnswer(first, 3, KNEW, NOW + 10 * DAY);
    expect(soon.lastCalibratedAt).toBe(NOW + 7 * DAY);
    const later = rateFirstAnswer(first, 3, KNEW, NOW + 14 * DAY);
    expect(later).toMatchObject({ lastCalibratedAt: NOW + 14 * DAY, recalibrationRemaining: 4 });
  });
});

describe('the level from saved ratings', () => {
  const memory = (state: 0 | 1 | 2 | 3) => ({ state }) as MemoryState;
  const rating = (cardId: string, grade: 1 | 3 | 4, at: number, before: MemoryState | null): ReviewRecord => ({
    cardId,
    grade,
    at,
    before,
    day: '2026-12-14',
    early: false,
    durationMs: 1000
  });
  const bands: Record<string, Band> = { a: 4, b: 3, c: 2 };

  it('counts only a first answer: a card with no memory state before it', () => {
    expect(isFirstAnswer(null)).toBe(true);
    expect(isFirstAnswer(undefined)).toBe(true);
    expect(isFirstAnswer(memory(0))).toBe(true);
    expect([1, 2, 3].map((s) => isFirstAnswer(memory(s as 1 | 2 | 3)))).toEqual([false, false, false]);
  });

  it('(g) moves the level on a first answer only, never on a review the scheduler brings back', () => {
    const level: Level = { rating: 1500, cardsRated: 40, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    expect(levelAfterRating(level, null, 3, KNEW, NOW)?.rating).toBeGreaterThan(1500);
    for (const state of [1, 2, 3] as const)
      for (const grade of [1, 3, 4] as const)
        expect(
          levelAfterRating(level, memory(state), 3, grade, NOW + DAY),
          `state ${state}, grade ${grade}`
        ).toBeNull();
    expect(levelAfterRating(level, null, undefined, MISSED, NOW), 'a personal expression').toBeNull();
  });

  it('(g) never moves the level for repeated reviews in the saved history, whatever they say', () => {
    const firsts = [rating('a', 1, NOW, null), rating('b', 3, NOW + 1000, null), rating('c', 3, NOW + 2000, null)];
    const reviews = [
      ...firsts,
      ...Array.from({ length: 40 }, (_, n) => rating('abc'[n % 3]!, n % 2 ? 1 : 4, NOW + DAY * (n + 1), memory(2)))
    ];
    const fromFirsts = answer(
      ['a', 'b', 'c'].map((id) => bands[id]!),
      (n) => n > 0
    ).at(-1)!;
    const level = levelFromHistory(reviews, (id) => bands[id]);
    expect(level.rating).toBeCloseTo(fromFirsts.rating, 10);
    expect(level.cardsRated).toBe(3);
    expect(
      levelFromHistory([...reviews].reverse(), (id) => bands[id]),
      'saved order does not matter'
    ).toEqual(level);
  });

  it('leaves the level alone for cards without a band and for a history that starts after a first answer', () => {
    const reviews = [rating('personal-1', 1, NOW, null), rating('a', 1, NOW + 1000, memory(2))];
    expect(levelFromHistory(reviews, (id) => bands[id])).toEqual(START_LEVEL);
  });
});
