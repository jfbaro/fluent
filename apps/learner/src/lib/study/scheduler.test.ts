import { OUTCOMES, SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import { describe, expect, it } from 'vitest';
import type { CardState, MemoryState } from '../storage/db.ts';
import {
  buildPlan,
  countProgress,
  isDoneToday,
  missedToReview,
  nextNewCards,
  pickNext,
  review,
  roomForMore,
  studyContext,
  whenNextDue
} from './scheduler.ts';
import { endOfDay } from '../local-day.ts';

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

  it('Mastered (4, also Effortless before two ratings) graduates a new card for a week or more', async () => {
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
    const order = ['n1', 'n2', 'n3', 'due'];
    const newCards = (n: number) => nextNewCards(order, states, n);
    const plan = buildPlan({ states, newCards, newPerDay: 2, introducedToday: 0, now: NOW });
    expect(plan).toEqual(['due', 'n1', 'n2']);
  });

  it('counts cards already introduced today against the limit and skips hidden cards', () => {
    const hidden: CardState = { id: 'n1', memory: null, hidden: true, updatedAt: 0 };
    const states = new Map([['n1', hidden]]);
    const plan = buildPlan({
      states,
      newCards: (n) => nextNewCards(['n1', 'n2', 'n3'], states, n),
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
      buildPlan({
        states,
        newCards: (n) => nextNewCards(order, states, n),
        newPerDay,
        introducedToday,
        now: NOW,
        more,
        cap
      }).filter((id) => id.startsWith('n'));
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
    const asked: number[] = [];
    const newCards = (n: number) => (asked.push(n), nextNewCards(['n1'], states, n));
    const plan = buildPlan({ states, newCards, newPerDay: 10, introducedToday: 0, now: NOW, cap: 5 });
    expect(plan).toHaveLength(5);
    expect(plan).not.toContain('n1');
    expect(asked, 'no new card is chosen at all').toEqual([]);
  });
});

describe('next card', () => {
  const GAP = SCHEDULER_DEFAULTS.returnGap;
  const MAX = SCHEDULER_DEFAULTS.maxShowsPerDay;

  it('shows every card of the round once before a missed card comes back', async () => {
    const missed = await rated('m', [1]);
    const states = new Map([[missed.id, missed]]);
    expect(pickNext(['m', 'a', 'b'], states, NOW + MIN, ['m'])).toEqual({ kind: 'card', id: 'a', early: false });
  });

  it('brings a missed card back only after other cards, and never twice in a row', async () => {
    const states = new Map<string, CardState>();
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    for (const id of ids) states.set(id, await rated(id, [1]));
    // All six were missed in order: only those with GAP others after them may come
    const next = pickNext(ids, states, NOW + 2 * MIN, ids);
    expect(next).toMatchObject({ kind: 'card', early: true });
    expect(ids.slice(0, ids.length - GAP)).toContain((next as { id: string }).id);
    // Two left: they take turns
    const two = new Map([...states].filter(([id]) => id === 'a' || id === 'b'));
    expect(pickNext(['a', 'b'], two, NOW + 2 * MIN, ['a', 'b'])).toMatchObject({ id: 'a' });
    expect(pickNext(['a', 'b'], two, NOW + 2 * MIN, ['a', 'b', 'a'])).toMatchObject({ id: 'b' });
  });

  it('lets a missed card that is the only one left wait for a later visit, when its step is due', async () => {
    const missed = await rated('m', [1]);
    const states = new Map([[missed.id, missed]]);
    expect(pickNext(['m'], states, NOW + MIN, ['m'])).toEqual({ kind: 'done' });
    expect(pickNext(['m'], states, NOW + 10 * MIN, ['m'])).toEqual({ kind: 'card', id: 'm', early: false });
    expect(whenNextDue(states, NOW + MIN, ['m'])).toBe(NOW + 10 * MIN);
  });

  it('shows a card at most the daily most, then leaves it to the next day', async () => {
    const thrice = await rated('m', Array(MAX).fill(1));
    const other = await rated('o', [1]);
    const states = new Map([thrice, other].map((s) => [s.id, s]));
    const today = [...Array(MAX).fill('m'), 'o'];
    const at = NOW + (MAX * 11 + 20) * MIN;
    expect(pickNext(['m', 'o'], states, at, today), 'the other missed card still comes').toMatchObject({ id: 'o' });
    expect(pickNext(['m'], states, at, today)).toEqual({ kind: 'done' });
    expect(whenNextDue(new Map([[thrice.id, thrice]]), at, today)).toBe(endOfDay(at) + 1);
    const tomorrow = endOfDay(NOW) + 9 * 3_600_000;
    expect(pickNext(['m'], states, tomorrow, [])).toEqual({ kind: 'card', id: 'm', early: false });
  });

  it('brings the missed cards back in a shuffled order, not the order they were missed in', async () => {
    const ids = Array.from({ length: 12 }, (_, n) => `c${n}`);
    const states = new Map<string, CardState>();
    for (const id of ids) states.set(id, await rated(id, [1]));
    const today = [...ids];
    const back: string[] = [];
    for (let n = 0; n < ids.length; n++) {
      const next = pickNext(ids, states, NOW + 2 * MIN, today);
      if (next.kind !== 'card') break;
      back.push(next.id);
      today.push(next.id);
    }
    expect(back.slice(0, 6)).not.toEqual(ids.slice(0, 6));
  });

  it('serves a learning step left from yesterday before reviews and new cards, early when not due yet', async () => {
    const late = new Date(NOW).setHours(23, 58, 0, 0);
    const missed = await rated('m', [1], late);
    const states = new Map([[missed.id, missed]]);
    const justAfterMidnight = endOfDay(NOW) + 2 * MIN;
    expect(pickNext(['n', 'm'], states, justAfterMidnight)).toEqual({ kind: 'card', id: 'm', early: true });
  });

  it('counts every card answered today whatever the rating, and how many of them come back', async () => {
    const knew = await rated('k', [3]);
    const missed = await rated('m', [1]);
    const states = new Map([knew, missed].map((s) => [s.id, s]));
    expect(isDoneToday(knew, NOW + MIN)).toBe(true);
    expect(countProgress(['k', 'm', 'n'], states, NOW + MIN, ['k', 'm'])).toEqual({ done: 2, total: 3, again: 1 });
    states.set('m', await rated('m', [1, 3]));
    expect(countProgress(['k', 'm', 'n'], states, NOW + 12 * MIN, ['k', 'm', 'm'])).toEqual({
      done: 2,
      total: 3,
      again: 0
    });
  });

  it('reports done when everything planned is finished', async () => {
    const g = await rated('g', [4]);
    expect(pickNext(['g'], new Map([['g', g]]), NOW + MIN, ['g'])).toEqual({ kind: 'done' });
    expect(pickNext([], new Map(), NOW)).toEqual({ kind: 'empty' });
  });

  it('leaves a learning step due after midnight to tomorrow', async () => {
    const late = new Date(NOW).setHours(23, 55, 0, 0);
    const missed = await rated('m', [1], late);
    expect(pickNext(['m'], new Map([['m', missed]]), late + MIN, ['m'])).toEqual({ kind: 'done' });
  });

  it('a session where most cards are missed: each card once per round, gaps between, a few shows a day, then done', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let x = seed;
      const random = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      const plan = Array.from({ length: 10 }, (_, n) => `n${n}`);
      const states = new Map<string, CardState>();
      const today: string[] = [];
      let now = NOW;
      for (let shown = 0; shown < 100; shown++) {
        const next = pickNext(plan, states, now, today);
        if (next.kind !== 'card') break;
        const seen = today.filter((id) => id === next.id).length;
        const grade = random() < (seen === 0 ? 0.7 : 0.5) ? 1 : 3;
        const memory = await review(states.get(next.id)?.memory ?? null, next.id, grade, now, 0.9, 365);
        states.set(next.id, { id: next.id, memory, hidden: false, updatedAt: now });
        today.push(next.id);
        now += 12_000;
      }
      expect(pickNext(plan, states, now, today), `seed ${seed} ends`).toEqual({ kind: 'done' });
      expect(today.slice(0, plan.length), 'the first round shows each card once').toEqual(plan);
      for (const id of plan) {
        const at = today.flatMap((r, n) => (r === id ? [n] : []));
        expect(at.length).toBeLessThanOrEqual(MAX);
        for (let k = 1; k < at.length; k++) expect(at[k]! - at[k - 1]!, `${id} came back too soon`).toBeGreaterThan(1);
      }
      expect(countProgress(plan, states, now, today)).toMatchObject({ done: 10, total: 10 });
    }
  });
});

describe('the end of a round (decision 0370)', () => {
  it('ends the round before the missed cards when they wait for the learner, and lists them oldest miss first', async () => {
    const now = NOW + 30 * 1000;
    const a = await rated('a', [1], NOW);
    const b = await rated('b', [3], NOW);
    const c = await rated('c', [1], NOW);
    const states = new Map([
      ['a', a],
      ['b', b],
      ['c', c]
    ]);
    const today = ['c', 'b', 'a'];
    expect(pickNext(['a', 'b', 'c'], states, now, today).kind, 'on their own they come back').toBe('card');
    expect(pickNext(['a', 'b', 'c'], states, now, today, undefined, { comeBack: false })).toEqual({ kind: 'done' });
    expect(missedToReview(['a', 'b', 'c'], states, now, today)).toEqual(['c', 'a']);
  });

  it('leaves out a card shown as often as a day allows, and a hidden one', async () => {
    const a = await rated('a', [1, 1, 1], NOW);
    const c = { ...(await rated('c', [1], NOW)), hidden: true };
    const now = NOW + 40 * MIN;
    const states = new Map([
      ['a', a],
      ['c', c]
    ]);
    expect(missedToReview(['a', 'c'], states, now, ['a', 'a', 'a', 'c'])).toEqual([]);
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

describe('room for extra new cards (decision 0110)', () => {
  const DAY = 86_400_000;
  /** A studied card due at `due`, last answered at `last` */
  const card = (id: string, due: number, last = NOW - 3 * DAY): CardState => ({
    id,
    memory: { state: 2, dueAt: new Date(due), lastReviewAt: new Date(last) } as MemoryState,
    hidden: false,
    updatedAt: last
  });
  const many = (prefix: string, n: number, due: number) =>
    Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, due));
  const room = (cards: CardState[], round = 10) => roomForMore(new Map(cards.map((c) => [c.id, c])), NOW, round, 100);

  it('leaves room while every one of the next seven days can take a whole round under the daily cap', () => {
    expect(room([])).toBe(true);
    expect(room(many('a', 90, NOW + DAY)), '90 tomorrow + 10 = 100').toBe(true);
    expect(room(many('a', 91, NOW + DAY)), '91 tomorrow + 10 > 100').toBe(false);
    expect(room(many('a', 91, NOW + 6 * DAY)), 'the busiest day counts, not only tomorrow').toBe(false);
    expect(room(many('a', 91, NOW + 8 * DAY)), 'past the seven days').toBe(true);
    expect(room(many('a', 95, NOW + DAY), 5), 'a smaller round fits').toBe(true);
  });

  it('spreads nothing: two busy days each need room of their own', () => {
    expect(room([...many('a', 60, NOW + DAY), ...many('b', 60, NOW + 2 * DAY)])).toBe(true);
  });

  it('catches up first: a card due today and not answered today leaves no room', () => {
    expect(room([card('late', NOW - DAY)])).toBe(false);
    expect(room([card('again', NOW + 10 * MIN, NOW - MIN)]), 'missed today, back later today').toBe(true);
    expect(room([{ ...card('late', NOW - DAY), hidden: true }]), 'a hidden card is not owed').toBe(true);
  });
});
