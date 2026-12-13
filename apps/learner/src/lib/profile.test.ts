import { describe, expect, it } from 'vitest';
import { addCount, emptyDay, type UsageDay } from '@fluent/shared/usage';
import type { MemoryState, ReviewRecord } from './db.ts';
import { buildProfile } from './profile.ts';
import { dayKey } from './scheduler.ts';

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
    expect(p.planFinished).toBe(0.9);
  });

  it('suggests more new cards to a learner who finishes the plan and remembers well', () => {
    const p = buildProfile({
      reviews: history(10, 10, 1),
      days: usageDays(10, 9),
      newPerDay: 10,
      retention: 0.9,
      now: NOW
    });
    expect(p.suggestedNewPerDay).toBe(15);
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
    expect(p.suggestedNewPerDay).toBe(5);
  });

  it('suggests fewer new cards to a learner who rarely finishes the plan', () => {
    const p = buildProfile({
      reviews: history(10, 10, 1),
      days: usageDays(10, 3),
      newPerDay: 20,
      retention: 0.9,
      now: NOW
    });
    expect(p.suggestedNewPerDay).toBe(15);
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
    expect(p.suggestedNewPerDay).toBeNull();
  });

  it('ignores Review now, new cards and reviews older than 30 days when measuring recall', () => {
    const reviews = history(40, 1, 1).map((r, i) => (i < 5 ? { ...r, early: true } : r));
    reviews.push({ ...reviews[0]!, before: null, grade: 1, early: false });
    const p = buildProfile({ reviews, days: [], newPerDay: 10, retention: 0.9, now: NOW });
    expect(p.studyDays).toBe(29);
    expect(p.recall).toEqual(null);
    expect(p.planFinished).toBeNull();
  });
});
