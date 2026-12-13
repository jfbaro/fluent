import { OUTCOMES } from '@fluent/shared/fsrs-settings';
import { describe, expect, it } from 'vitest';
import type { CardState } from './db.ts';
import { buildPlan, countProgress, endOfDay, isDoneToday, pickNext, review, studyContext } from './scheduler.ts';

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
  it('Knew it (3) starts the 10-minute step on a new card and Missed it (1) the 1-minute one', async () => {
    expect(OUTCOMES).toEqual({ knew: 3, missed: 1, known: 4 });
    const knew = await review(null, 'b', OUTCOMES.knew, NOW, 0.9, 365);
    expect(knew.state).toBe(1);
    expect(knew.dueAt.getTime() - NOW).toBe(10 * MIN);
    const missed = await review(null, 'c', OUTCOMES.missed, NOW, 0.9, 365);
    expect(missed.dueAt.getTime() - NOW).toBe(1 * MIN);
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

  it('suppresses new cards when the due backlog reaches the cap', async () => {
    const states = new Map<string, CardState>();
    for (let i = 0; i < 5; i++) states.set(`d${i}`, await rated(`d${i}`, [4], NOW - 40 * 86_400_000));
    const plan = buildPlan({ states, newOrder: ['n1'], newPerDay: 10, introducedToday: 0, now: NOW, cap: 5 });
    expect(plan).toHaveLength(5);
    expect(plan).not.toContain('n1');
  });
});

describe('next card', () => {
  it('waits for a learning step and offers early review inside the window', async () => {
    const learning = await rated('l', [3]);
    const states = new Map([[learning.id, learning]]);
    const next = pickNext(['l'], states, NOW + 2 * MIN);
    expect(next.kind).toBe('wait');
    if (next.kind === 'wait') expect(next.early).toBe('l');
  });

  it('serves due learning steps before new cards and finishes graduated cards', async () => {
    const learning = await rated('l', [3]);
    const states = new Map([[learning.id, learning]]);
    expect(pickNext(['n', 'l'], states, NOW + 11 * MIN)).toEqual({ kind: 'card', id: 'l', early: false });
    const graduated = await rated('g', [4]);
    states.set('g', graduated);
    expect(isDoneToday(graduated, NOW + MIN)).toBe(true);
    expect(countProgress(['g', 'l', 'n'], states, NOW + MIN)).toEqual({ done: 1, total: 3 });
  });

  it('reports done when everything planned is finished', async () => {
    const g = await rated('g', [4]);
    expect(pickNext(['g'], new Map([['g', g]]), NOW + MIN)).toEqual({ kind: 'done' });
    expect(pickNext([], new Map(), NOW)).toEqual({ kind: 'empty' });
  });
});

describe('study context for usage statistics', () => {
  it('counts the plan, overdue and learned cards without naming any card', async () => {
    const overdue = await rated('old', [4], NOW - 60 * 86_400_000);
    const fresh = await rated('new', [4]);
    const learning = await rated('learning', [3]);
    const hidden: CardState = { ...(await rated('hidden', [4], NOW - 60 * 86_400_000)), hidden: true };
    const states = new Map([overdue, fresh, learning, hidden].map((s) => [s.id, s]));
    expect(studyContext(['old', 'n1'], states, NOW)).toEqual({ planSize: 2, overdue: 1, learned: 2 });
  });
});
