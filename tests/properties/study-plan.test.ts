/**
 * Properties of studying (decisions 0030, 0057, 0070, 0110 and 0370): what one rating does to a card's schedule, the
 * day's plan, a whole day of study in any time zone, and the learner's swipe layout. A day is played with any ratings,
 * hides and pauses, and checked against the rules the decisions state, not against the code's own steps.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCHEDULER_DEFAULTS } from '../../packages/shared/src/fsrs-settings.ts';
import { DAY_MS, HOUR_MS, MINUTE_MS } from '../../packages/shared/src/time.ts';
import type { CardState, MemoryState } from '../../apps/learner/src/lib/storage/db.ts';
import { dayKey, endOfDay, startOfDay } from '../../apps/learner/src/lib/local-day.ts';
import {
  ACTIONS,
  DEFAULT_LAYOUT,
  EXITS,
  actionOf,
  assign,
  exitOf,
  isLayout,
  readSavedLayout,
  type SwipeLayout
} from '../../apps/learner/src/lib/study/gestures.ts';
import {
  answeredToday,
  buildPlan,
  countProgress,
  isDue,
  missedToReview,
  nextNewCards,
  pickNext,
  retrievability,
  review,
  roomForMore,
  whenNextDue
} from '../../apps/learner/src/lib/study/scheduler.ts';
import { runs } from './property-runs.ts';
import { inZone, localMoment, localTime, zone } from './zones.ts';

type Grade = 1 | 3 | 4;
const grade = fc.constantFrom<Grade>(1, 3, 4);
/** Desired retention and longest interval in days, as Settings offers them */
const retention = fc.constantFrom(0.8, 0.85, 0.9, 0.95, 0.97);
const maxInterval = fc.constantFrom(30, 180, 365, 36_500);
const { maxShowsPerDay, dailyCap } = SCHEDULER_DEFAULTS;

/** A card's past: the ratings it had, each some hours after the one before */
const past = fc.array(fc.record({ hours: fc.integer({ min: 0, max: 24 * 40 }), grade }), { maxLength: 6 });

/** Plays a card's past ratings so that the last one ends `before` the given time */
async function replay(
  id: string,
  ratings: readonly { hours: number; grade: Grade }[],
  before: number,
  settings: { retention: number; maxInterval: number }
): Promise<MemoryState | null> {
  let at = before - ratings.reduce((sum, r) => sum + r.hours * HOUR_MS + MINUTE_MS, 0);
  let memory: MemoryState | null = null;
  for (const r of ratings) {
    at += r.hours * HOUR_MS + MINUTE_MS;
    memory = await review(memory, id, r.grade, at, settings.retention, settings.maxInterval);
  }
  return memory;
}

describe('one rating', () => {
  it('moves the card on: one more repetition, due after now and within the longest interval, sane memory', async () => {
    await fc.assert(
      fc.asyncProperty(
        past,
        grade,
        fc.integer({ min: 0, max: 400 * 24 }),
        retention,
        maxInterval,
        async (ratings, g, hoursLater, r, max) => {
          const start = Date.UTC(2026, 0, 1);
          const before = await replay('c', ratings, start, { retention: r, maxInterval: max });
          const now = start + hoursLater * HOUR_MS;
          const after = await review(before, 'c', g, now, r, max);
          expect(after.reps).toBe((before?.reps ?? 0) + 1);
          expect(after.lastReviewAt?.getTime()).toBe(now);
          expect(after.dueAt.getTime()).toBeGreaterThan(now);
          expect(after.dueAt.getTime() - now).toBeLessThanOrEqual(max * DAY_MS);
          expect(Number.isFinite(after.stability) && after.stability > 0).toBe(true);
          expect(after.difficulty).toBeGreaterThanOrEqual(1);
          expect(after.difficulty).toBeLessThanOrEqual(10);
          if (g === 1) {
            // Missed it: back on the ten minute step (decision 0057)
            expect([1, 3]).toContain(after.state);
            expect(after.dueAt.getTime() - now).toBe(10 * MINUTE_MS);
          } else {
            // Knew it and Mastered finish the card for today (decisions 0030 and 0059)
            expect(after.state).toBe(2);
            expect(after.dueAt.getTime()).toBeGreaterThan(endOfDay(now));
          }
        }
      ),
      runs(150)
    );
  });

  it('gives the same schedule every time, so every phone that replays a rating agrees (C-STUDY-11)', async () => {
    await fc.assert(
      fc.asyncProperty(past, grade, retention, maxInterval, async (ratings, g, r, max) => {
        const start = Date.UTC(2026, 3, 1);
        const before = await replay('same', ratings, start, { retention: r, maxInterval: max });
        const one = await review(before, 'same', g, start + HOUR_MS, r, max);
        const two = await review(before && { ...before }, 'same', g, start + HOUR_MS, r, max);
        expect(two).toEqual(one);
      }),
      runs(100)
    );
  });

  it('never brings Mastered back sooner than Knew it, nor Knew it sooner than Missed it (C-STUDY-11)', async () => {
    await fc.assert(
      fc.asyncProperty(
        past,
        fc.integer({ min: 0, max: 200 * 24 }),
        retention,
        maxInterval,
        async (ratings, h, r, max) => {
          const start = Date.UTC(2026, 5, 1);
          const before = await replay('order', ratings, start, { retention: r, maxInterval: max });
          const now = start + h * HOUR_MS;
          const due = async (g: Grade) => (await review(before, 'order', g, now, r, max)).dueAt.getTime();
          const [missed, knew, mastered] = [await due(1), await due(3), await due(4)];
          expect(missed).toBeLessThanOrEqual(knew);
          expect(knew).toBeLessThanOrEqual(mastered);
        }
      ),
      runs(150)
    );
  });

  it('the chance of recall stays between 0 and 1 and only falls as time passes', async () => {
    await fc.assert(
      fc.asyncProperty(
        past,
        fc.integer({ min: 0, max: 100 * 24 }),
        fc.integer({ min: 0, max: 100 * 24 }),
        retention,
        maxInterval,
        async (ratings, a, b, r, max) => {
          const start = Date.UTC(2026, 7, 1);
          const memory = await replay('recall', ratings, start, { retention: r, maxInterval: max });
          const [early, late] = [start + Math.min(a, b) * HOUR_MS, start + Math.max(a, b) * HOUR_MS];
          const p = await retrievability(memory, early, r, max);
          const q = await retrievability(memory, late, r, max);
          for (const x of [p, q]) expect(x >= 0 && x <= 1).toBe(true);
          expect(q).toBeLessThanOrEqual(p);
        }
      ),
      runs(100)
    );
  });
});

/** A learner's cards as a day begins: never studied, studied before today, hidden */
const library = fc.uniqueArray(
  fc.record({
    id: fc.integer({ min: 0, max: 60 }).map((n) => `c${n}`),
    past,
    hidden: fc.oneof({ weight: 1, arbitrary: fc.constant(true) }, { weight: 6, arbitrary: fc.constant(false) })
  }),
  { selector: (c) => c.id, minLength: 1, maxLength: 24 }
);

/** One moment of a study session: a pause, then a rating, sometimes a card hidden on the side */
const moment = fc.record({
  pauseMinutes: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 6 })),
  grade: fc.oneof({ weight: 3, arbitrary: fc.constant<Grade>(1) }, { weight: 4, arbitrary: grade }),
  hide: fc.oneof({ weight: 12, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: fc.nat() })
});

const day = fc.record({
  zone,
  start: localMoment(6, 10),
  cards: library,
  // The new-card order lists each card once: personal expressions, then the catalog (decision 0082)
  newOrder: fc.uniqueArray(
    fc.integer({ min: 0, max: 60 }).map((n) => `c${n}`),
    { maxLength: 40 }
  ),
  newPerDay: fc.constantFrom(0, 5, 10, 15, 20, 30),
  introducedToday: fc.integer({ min: 0, max: 12 }),
  more: fc.constantFrom(0, 0, 10),
  comeBack: fc.boolean(),
  moments: fc.array(moment, { minLength: 1, maxLength: 40 }),
  retention,
  maxInterval
});

type Day = typeof day extends fc.Arbitrary<infer T> ? T : never;

/** The learner's cards as the day begins, every past rating before today's midnight */
async function statesAt(cards: Day['cards'], now: number, d: Day) {
  const states = new Map<string, CardState>();
  const midnight = startOfDay(now) - HOUR_MS;
  for (const c of cards) {
    const memory = c.past.length ? await replay(c.id, c.past, midnight, d) : null;
    states.set(c.id, { id: c.id, memory, hidden: c.hidden, updatedAt: midnight });
  }
  return states;
}

/** A card's state; a catalog card never studied has none yet */
const stateOf = (states: Map<string, CardState>, id: string): CardState =>
  states.get(id) ?? { id, memory: null, hidden: false, updatedAt: 0 };

function planFor(states: Map<string, CardState>, now: number, d: Day): string[] {
  return buildPlan({
    states,
    newCards: (count) => nextNewCards(d.newOrder, states, count),
    newPerDay: d.newPerDay,
    introducedToday: d.introducedToday,
    now,
    more: d.more
  });
}

describe('the day', () => {
  it('plans due work first, by when it fell due, then new cards up to the day’s allowance, each card once (C-STUDY-12)', async () => {
    await fc.assert(
      fc.asyncProperty(day, (d) =>
        inZone(d.zone, async () => {
          const now = localTime(d.start);
          const states = await statesAt(d.cards, now, d);
          const plan = planFor(states, now, d);
          expect(new Set(plan).size).toBe(plan.length);
          const isNew = (id: string) => !states.get(id)?.memory;
          const due = plan.filter((id) => !isNew(id));
          const fresh = plan.filter(isNew);
          expect(plan).toEqual([...due, ...fresh]);
          for (const id of plan) expect(states.get(id)?.hidden ?? false).toBe(false);
          const dueAt = due.map((id) => states.get(id)!.memory!.dueAt.getTime());
          expect(dueAt).toEqual([...dueAt].sort((a, b) => a - b));
          expect(due.length).toBeLessThanOrEqual(dailyCap);
          const allowance = Math.max(
            0,
            Math.min(d.newPerDay + d.more - d.introducedToday, dailyCap + d.more - due.length)
          );
          expect(fresh).toEqual(nextNewCards(d.newOrder, states, allowance));
          // Every card due today is in the plan while the cap leaves room
          const allDue = [...states.values()].filter((s) => isDue(s, now)).map((s) => s.id);
          if (allDue.length <= dailyCap) for (const id of allDue) expect(due).toContain(id);
        })
      ),
      runs(100)
    );
  });

  it('shows every card of the round once before any comes back, a missed card at most three times, and ends (C-STUDY-13)', async () => {
    await fc.assert(
      fc.asyncProperty(day, (d) =>
        inZone(d.zone, async () => {
          let now = localTime(d.start);
          const states = await statesAt(d.cards, now, d);
          const plan = planFor(states, now, d);
          const rated: string[] = [];
          const shows = new Map<string, number>();
          const bound = plan.length * maxShowsPerDay + 1;
          let last: string | null = null;
          let next = pickNext(plan, states, now, rated, new Set(), { comeBack: d.comeBack });
          for (let step = 0; next.kind === 'card'; step++) {
            expect(step, 'the day ends').toBeLessThan(bound);
            const { id } = next;
            const s = stateOf(states, id);
            expect(plan).toContain(id);
            expect(s.hidden).toBe(false);
            if (answeredToday(s, now)) {
              // A card comes back only once every other card of the round was answered (decision 0070)...
              const waiting = plan.filter((p) => !stateOf(states, p).hidden && !answeredToday(states.get(p), now));
              expect(waiting).toEqual([]);
              // ...when the learner wants the missed cards (decision 0370)...
              expect(d.comeBack).toBe(true);
              // ...and never right after itself unless its ten minutes are up
              if (last === id) expect(s.memory!.dueAt.getTime()).toBeLessThanOrEqual(now);
            }
            const shown = (shows.get(id) ?? 0) + 1;
            expect(shown).toBeLessThanOrEqual(maxShowsPerDay);
            shows.set(id, shown);
            const m = d.moments[step % d.moments.length]!;
            const memory = await review(s.memory, id, m.grade, now, d.retention, d.maxInterval);
            states.set(id, { ...s, memory, updatedAt: now });
            rated.push(id);
            last = id;
            if (m.hide !== null) {
              const target = plan[m.hide % plan.length]!;
              states.set(target, { ...stateOf(states, target), hidden: true, hiddenAt: now });
            }
            now += m.pauseMinutes * MINUTE_MS;
            next = pickNext(plan, states, now, rated, new Set(), { comeBack: d.comeBack });
          }
          expect(next.kind).toBe(plan.length ? 'done' : 'empty');
          const left = plan.filter((id) => !stateOf(states, id).hidden);
          const missed = missedToReview(plan, states, now, rated);
          if (d.comeBack) {
            // Two or more missed cards always have one that may come; a lone one waits for its ten minutes
            expect(missed.length).toBeLessThanOrEqual(1);
            if (missed.length) {
              expect(rated.at(-1)).toBe(missed[0]);
              expect(states.get(missed[0]!)!.memory!.dueAt.getTime()).toBeGreaterThan(now);
            }
          }
          expect(new Set(missed).size).toBe(missed.length);
          for (const id of missed) expect(shows.get(id)!).toBeLessThan(maxShowsPerDay);
          expect(missed).toEqual([...missed].sort((a, b) => rated.lastIndexOf(a) - rated.lastIndexOf(b)));
          const count = countProgress(plan, states, now, rated);
          expect(count.total).toBe(left.length);
          expect(count.done).toBe(left.filter((id) => answeredToday(states.get(id), now)).length);
          expect(count.again).toBe(missed.length);
          if (left.length && !d.comeBack) expect(count.done).toBe(left.length);
          const nextDue = whenNextDue(states, now, rated);
          if (nextDue !== null) expect(nextDue).toBeGreaterThan(now);
        })
      ),
      runs(120)
    );
  });

  it('room for more new cards is the same or less for a bigger round and the same or more for a bigger cap', async () => {
    await fc.assert(
      fc.asyncProperty(
        day,
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 0, max: 120 }),
        fc.integer({ min: 0, max: 120 }),
        (d, r1, r2, c1, c2) =>
          inZone(d.zone, async () => {
            const now = localTime(d.start);
            const states = await statesAt(d.cards, now, d);
            const [small, big] = [Math.min(r1, r2), Math.max(r1, r2)];
            const [low, high] = [Math.min(c1, c2), Math.max(c1, c2)];
            if (roomForMore(states, now, big, low)) {
              expect(roomForMore(states, now, small, low)).toBe(true);
              expect(roomForMore(states, now, big, high)).toBe(true);
            }
          })
      ),
      runs(100)
    );
  });
});

describe('the learner’s calendar in any time zone', () => {
  it('every moment lies in one day that starts at its midnight and ends where the next day starts', async () => {
    await fc.assert(
      fc.asyncProperty(zone, localMoment(0, 24), (name, at) =>
        inZone(name, () => {
          const t = localTime(at);
          const [start, end] = [startOfDay(t), endOfDay(t)];
          expect(start).toBeLessThanOrEqual(t);
          expect(t).toBeLessThanOrEqual(end);
          expect(dayKey(start)).toBe(dayKey(t));
          expect(dayKey(end)).toBe(dayKey(t));
          expect(startOfDay(end + 1)).toBe(end + 1);
          expect(dayKey(end + 1) > dayKey(t)).toBe(true);
          // 23 to 25 hours, summer time included
          expect(end + 1 - start).toBeGreaterThanOrEqual(23 * HOUR_MS);
          expect(end + 1 - start).toBeLessThanOrEqual(25 * HOUR_MS);
        })
      ),
      runs(300)
    );
  });
});

describe('the swipe layout (decision 0130)', () => {
  const exit = fc.constantFrom(...EXITS);
  const action = fc.constantFrom(...ACTIONS);

  it('any reassignment keeps every action on exactly one swipe, and the swipe does what was assigned (C-STUDY-09)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.tuple(exit, action), { maxLength: 12 }), async (moves) => {
        let layout: SwipeLayout = { ...DEFAULT_LAYOUT };
        for (const [e, a] of moves) {
          layout = assign(layout, e, a);
          expect(isLayout(layout)).toBe(true);
          expect(actionOf(layout, e)).toBe(a);
          for (const b of ACTIONS) expect(actionOf(layout, exitOf(layout, b))).toBe(b);
        }
        expect(readSavedLayout(JSON.parse(JSON.stringify(layout))).layout).toEqual(layout);
      }),
      runs(300)
    );
  });

  it('whatever was saved, the layout read back is a whole one', async () => {
    const saved = fc.oneof(
      fc.jsonValue(),
      fc.record({ left: fc.string(), right: fc.string() }),
      fc.dictionary(fc.constantFrom(...EXITS, 'side'), fc.constantFrom(...ACTIONS, 'effortless', 'recalled', 1, null))
    );
    await fc.assert(
      fc.asyncProperty(saved, async (value) => {
        expect(isLayout(readSavedLayout(value).layout)).toBe(true);
      }),
      runs(500)
    );
  });
});
