import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayKey, sameLocalDay } from './local-day.ts';

afterEach(() => vi.unstubAllEnvs());

describe("the learner's own day", () => {
  it('says an invitation earned at 20:00 in São Paulo was earned today until local midnight, not UTC midnight (R309)', () => {
    vi.stubEnv('TZ', 'America/Sao_Paulo');
    const earned = new Date('2026-12-19T20:00:00-03:00').getTime();
    const laterThatEvening = new Date('2026-12-19T22:30:00-03:00').getTime();
    const nextMorning = new Date('2026-12-20T08:00:00-03:00').getTime();
    expect(dayKey(earned)).toBe('2026-12-19');
    expect(sameLocalDay(earned, laterThatEvening)).toBe(true);
    expect(sameLocalDay(earned, nextMorning)).toBe(false);
  });
});
