import { OUTCOMES } from '@fluent/shared/fsrs-settings';
import { describe, expect, it } from 'vitest';
import type { CardState } from './db.ts';
import {
  buildPlan,
  countProgress,
  endOfDay,
  isDoneToday,
  nextNewCards,
  pickNext,
  review,
  studyContext
} from './scheduler.ts';

const NOW = new Date('2026-12-12T10:00:00').getTime();
const MIN = 60_000;

async function rated(id: string, grades: (1 | 3 | 4)[], start = NOW): Promise<CardState> {
  let memory = null;
  let t = start;
  for (const g of grades) {
    memory = await review(memory, id, g, t, 0.9, 365);
    t += 11 * MIN;
  }
  return { id, memory, hidden: false, updatedAt: t };
}

describe('grades', () => {
  it('Knew it (3) finishes a new card for today, and Missed it (1) brings it back in 10 minutes (decision 0057)', async () => {
    expect(OUTCOMES).toEqual({ knew: 3, missed: 1, known: 4 });
    const knew = await review(null, 'b', OUTCOMES.knew, NOW, 0.9, 365);
    expect(knew.state, 'graduated to review').toBe(2);
    expect(knew.dueAt.getTime()).toBeGreaterThan(endOfDay(NOW));
    const missed = await review(null, 'c', OUTCOMES.missed, NOW, 0.9, 365);
    expect(missed.state).toBe(1);
    expect(missed.dueAt.getTime() - NOW).toBe(10 * MIN);
    const known = await review(missed, 'c', OUTCOMES.knew, NOW + 30_000, 0.9, 365);
    expect(known.state, 'Knew it after a miss ends the step, even before it was due').toBe(2);
  });

  it('a card left in the second of the old 1 and 10 minute steps finishes with Knew it', async () => {
    const before = await review(null, 'old', OUTCOMES.knew, NOW, 0.9, 365);
    const secondStep = { ...before, state: 1, learningStep: 1 } as typeof before;
    const after = await review(secondStep, 'old', OUTCOMES.knew, NOW + 10 * MIN, 0.9, 365);
    expect(after.state).toBe(2);
  });

  it('Know it by heart (4, also Effortless before two ratings) graduates a new card for a week or more', async () => {
    const easy = await review(null, 'a', OUTCOMES.known, NOW, 0.9, 365);
    expect(easy.state).toBe(2);
    expect(easy.dueAt.getTime()).toBeGreaterThan(endOfDay(NOW));
    expect(easy.dueAt.getTime() - NOW, 'about a week, fuzz included').toBeGreaterThan(5 * 86_400_000);
  });
});

describe('daily plan', () => {
  it('puts due work first, then new cards up to the daily limit', async () => {
    const due = await rated('due', [4], NOW - 30 * 86_400_000);
    const states = new Map([[due.id, due]]);
    const plan = buildPlan({ states, newOrder: ['n1', 'n2', 'n3', 'due'], newPerDay: 2, introducedToday: 0, now: NOW });
    expect(plan).toEqual(['due', 'n1', 'n2']);
  });

  it('counts cards already introduced today against the limit and skips hidden cards', () => {
    const hidden: CardState = { id: 'n1', memory: null, hidden: true, updatedAt: 0 };
    const plan = buildPlan({
      states: new Map([['n1', hidden]]),
      newOrder: ['n1', 'n2', 'n3'],
      newPerDay: 3,
      introducedToday: 2,
      now: NOW
    });
    expect(plan).toEqual(['n2']);
  });

  it('adds the rounds asked for with Learn more beyond the daily limit, even past the cap', async () => {
    const states = new Map<string, CardState>();
    for (let i = 0; i < 5; i++) states.set(`d${i}`, await rated(`d${i}`, [4], NOW - 40 * 86_400_000));
    const order = ['n1', 'n2', 'n3', 'n4'];
    const plan = (more: number, newPerDay: number, introducedToday: number, cap?: number) =>
      buildPlan({ states, newOrder: order, newPerDay, introducedToday, now: NOW, more, cap }).filter((id) =>
        id.startsWith('n')
      );
    expect(plan(1, 2, 2), 'the daily limit is used up; one more was asked for').toEqual(['n1']);
    expect(plan(2, 10, 0, 5), 'the due cards fill the cap; two more were asked for').toEqual(['n1', 'n2']);
  });

  it('finds the next new cards, leaving out studied, hidden and skipped ones', async () => {
    const studied = await rated('a', [3]);
    const hidden: CardState = { id: 'b', memory: null, hidden: true, updatedAt: 0 };
    const states = new Map([studied, hidden].map((s) => [s.id, s]));
    expect(nextNewCards(['a', 'b', 'c', 'd', 'e'], states, 2, new Set(['c']))).toEqual(['d', 'e']);
  });

  it('suppresses new cards when the due backlog reaches the cap', async () => {
    const states = new Map<string, CardState>();
    for (let i = 0; i < 5; i++) states.set(`d${i}`, await rated(`d${i}`, [4], NOW - 40 * 86_400_000));
    const plan = buildPlan({ states, newOrder: ['n1'], newPerDay: 10, introducedToday: 0, now: NOW, cap: 5 });
    expect(plan).toHaveLength(5);
    expect(plan).not.toContain('n1');
  });
});

describe('next card', () => {
  it('never waits: with nothing else left, the learning step due soonest comes at once, marked early', async () => {
    const first = await rated('first', [1]);
    const second = await rated('second', [1], NOW + MIN);
    const states = new Map([first, second].map((s) => [s.id, s]));
    expect(pickNext(['first', 'second'], states, NOW + 2 * MIN)).toEqual({ kind: 'card', id: 'first', early: true });
  });

  it('serves new cards before a learning step that is not due yet, and a due step before new cards', async () => {
    const learning = await rated('l', [1]);
    const states = new Map([[learning.id, learning]]);
    expect(pickNext(['l', 'n'], states, NOW + 2 * MIN)).toEqual({ kind: 'card', id: 'n', early: false });
    expect(pickNext(['n', 'l'], states, NOW + 11 * MIN)).toEqual({ kind: 'card', id: 'l', early: false });
  });

  it('counts a new card rated Knew it as done at once, and a missed one only once it is known', async () => {
    const knew = await rated('k', [3]);
    const missed = await rated('m', [1]);
    const states = new Map([knew, missed].map((s) => [s.id, s]));
    expect(isDoneToday(knew, NOW + MIN)).toBe(true);
    expect(countProgress(['k', 'm', 'n'], states, NOW + MIN)).toEqual({ done: 1, total: 3 });
    states.set('m', await rated('m', [1, 3]));
    expect(countProgress(['k', 'm', 'n'], states, NOW + 12 * MIN)).toEqual({ done: 2, total: 3 });
  });

  it('reports done when everything planned is finished', async () => {
    const g = await rated('g', [4]);
    expect(pickNext(['g'], new Map([['g', g]]), NOW + MIN)).toEqual({ kind: 'done' });
    expect(pickNext([], new Map(), NOW)).toEqual({ kind: 'empty' });
  });

  it('leaves a learning step due after midnight to tomorrow', async () => {
    const late = new Date(NOW).setHours(23, 55, 0, 0);
    const missed = await rated('m', [1], late);
    expect(pickNext(['m'], new Map([['m', missed]]), late + MIN)).toEqual({ kind: 'done' });
  });
});

describe('study context for usage statistics', () => {
  it('counts the plan, overdue and learned cards without naming any card', async () => {
    const overdue = await rated('old', [4], NOW - 60 * 86_400_000);
    const fresh = await rated('new', [4]);
    const learning = await rated('learning', [1]);
    const hidden: CardState = { ...(await rated('hidden', [4], NOW - 60 * 86_400_000)), hidden: true };
    const states = new Map([overdue, fresh, learning, hidden].map((s) => [s.id, s]));
    expect(studyContext(['old', 'n1'], states, NOW)).toEqual({ planSize: 2, overdue: 1, learned: 2 });
  });
});
