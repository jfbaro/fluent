import { describe, expect, it } from 'vitest';
import { addCount, emptyDay, type UsageDay } from '@fluent/shared/usage';
import type { MemoryState, ReviewRecord } from '../storage/db.ts';
import { buildProfile, offeredSuggestion } from './profile.ts';
import { dayKey } from '../local-day.ts';

const NOW = new Date('2026-12-12T21:00:00').getTime();
const DAY = 86_400_000;

const learned = { state: 2 } as MemoryState;

/** `perDay` due reviews at 19:xx local time on each of `days` days, `forgot` of them each day rated Really hard */
function history(days: number, perDay: number, forgot: number): ReviewRecord[] {
  const out: ReviewRecord[] = [];
  for (let d = 1; d <= days; d++) {
    const base = new Date(NOW - d * DAY);
    base.setHours(19, 0, 0, 0);
    for (let i = 0; i < perDay; i++) {
      const at = base.getTime() + i * 10_000;
      out.push({
        cardId: `c${i}`,
        grade: i < forgot ? 1 : 3,
        at,
        day: dayKey(at),
        before: learned,
        early: false,
        durationMs: 4000
      });
    }
  }
  return out;
}

function usageDays(days: number, finished: number): UsageDay[] {
  return Array.from({ length: days }, (_, i) => {
    const d = emptyDay(new Date(NOW - (i + 1) * DAY).toISOString().slice(0, 10));
    addCount(d, 'session.count');
    if (i < finished) addCount(d, 'study.done');
    return d;
  });
}

describe('learner profile', () => {
  it('describes how the learner studies: recall, pace, usual hour and plan completion', () => {
    const p = buildProfile({
      reviews: history(10, 10, 1),
      days: usageDays(10, 9),
      newPerDay: 10,
      retention: 0.9,
      now: NOW
    });
    expect(p.studyDays).toBe(10);
    expect(p.ratingsPerStudyDay).toBe(10);
    expect(p.recall).toEqual({ reviewed: 100, rate: 0.9 });
    expect(p.secondsPerCard).toBe(4);
    expect(p.usualHour).toBe(19);
    expect(p.planDays).toEqual({ finished: 9, used: 10 });
  });

  it('suggests more new cards to a learner who finishes the plan and remembers well', () => {
    const p = buildProfile({
      reviews: history(10, 10, 1),
      days: usageDays(10, 9),
      newPerDay: 10,
      retention: 0.9,
      now: NOW
    });
    expect(p.suggestion).toEqual({ newPerDay: 15, why: 'doingWell' });
  });

  it('suggests fewer new cards to a learner who forgets more than the target allows', () => {
    const p = buildProfile({
      reviews: history(10, 10, 3),
      days: usageDays(10, 9),
      newPerDay: 10,
      retention: 0.9,
      now: NOW
    });
    expect(p.recall?.rate).toBe(0.7);
    expect(p.suggestion).toEqual({ newPerDay: 5, why: 'forgetting' });
  });

  it('suggests fewer new cards to a learner who rarely finishes the plan', () => {
    const p = buildProfile({
      reviews: history(10, 10, 1),
      days: usageDays(10, 3),
      newPerDay: 20,
      retention: 0.9,
      now: NOW
    });
    expect(p.suggestion).toEqual({ newPerDay: 15, why: 'unfinished' });
  });

  it('suggests nothing and names no usual hour before a week of study', () => {
    const p = buildProfile({
      reviews: history(3, 10, 0),
      days: usageDays(3, 3),
      newPerDay: 10,
      retention: 0.9,
      now: NOW
    });
    expect(p.usualHour).toBeNull();
    expect(p.recall).toEqual({ reviewed: 30, rate: 1 });
    expect(p.suggestion).toBeNull();
  });

  it('ignores Review now, new cards and reviews older than 30 days when measuring recall', () => {
    const reviews = history(40, 1, 1).map((r, i) => (i < 5 ? { ...r, early: true } : r));
    reviews.push({ ...reviews[0]!, before: null, grade: 1, early: false });
    const p = buildProfile({ reviews, days: [], newPerDay: 10, retention: 0.9, now: NOW });
    expect(p.studyDays).toBe(29);
    expect(p.recall).toEqual(null);
    expect(p.planDays).toBeNull();
  });

  it('suggests only the counts Settings offers, never below 5 or above the largest', () => {
    const well = { reviews: history(10, 10, 1), days: usageDays(10, 9), retention: 0.9, now: NOW };
    expect(buildProfile({ ...well, newPerDay: 20 }).suggestion?.newPerDay).toBe(30);
    expect(buildProfile({ ...well, newPerDay: 30 }).suggestion).toBeNull();
    expect(buildProfile({ ...well, newPerDay: 25 }).suggestion?.newPerDay).toBe(30);
    const unfinished = { ...well, days: usageDays(10, 2) };
    expect(buildProfile({ ...unfinished, newPerDay: 5 }).suggestion).toBeNull();
    expect(buildProfile({ ...unfinished, newPerDay: 30 }).suggestion?.newPerDay).toBe(20);
  });
});

describe('the suggestion Progress offers', () => {
  const more = { newPerDay: 15, why: 'doingWell' } as const;

  it('is offered while it would change the setting', () => {
    expect(offeredSuggestion(more, 10, null, NOW)).toEqual(more);
    expect(offeredSuggestion(more, 15, null, NOW)).toBeNull();
    expect(offeredSuggestion(null, 10, null, NOW)).toBeNull();
  });

  it('stays away two weeks after Not now, unless a different one comes', () => {
    const putOff = { newPerDay: 15, at: NOW - 3 * DAY };
    expect(offeredSuggestion(more, 10, putOff, NOW)).toBeNull();
    expect(offeredSuggestion(more, 10, { ...putOff, at: NOW - 15 * DAY }, NOW)).toEqual(more);
    expect(offeredSuggestion({ newPerDay: 5, why: 'unfinished' }, 10, putOff, NOW)?.newPerDay).toBe(5);
  });
});
