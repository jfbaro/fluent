import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../study/difficulty.ts';
import {
  currentPass,
  markHeard,
  missesLeftOut,
  newPlace,
  passOrder,
  placeOf,
  poolOf,
  validPlace,
  type ListenSource,
  type PassPlace,
  type PassPool
} from './listen-pass.ts';

const START = 1_000;
/** A place of a pass that began at START, with these expressions heard at these times */
const place = (heard: Record<string, number> = {}, current: string | null = null): PassPlace => ({
  ...newPlace(7, START, heard),
  current
});
const pool = (misses: [string, number][], catalog: string[]): PassPool => ({
  misses: misses.map(([id, missedAt]) => ({ id, missedAt })),
  catalog
});

describe('Listen pass: missed expressions, then the catalog (decision 0099)', () => {
  it('plays the missed expressions first, hardest first, then the catalog without them', () => {
    const order = passOrder(
      pool(
        [
          ['m1', 500],
          ['m2', 400]
        ],
        ['c1', 'm2', 'c2']
      ),
      place(),
      false
    )!;
    expect(order).toEqual({
      cards: ['m1', 'm2', 'c1', 'c2'],
      from: 0,
      passed: 0,
      fresh: true,
      missed: 2,
      missedAfter: 2
    });
  });

  it('leaves a missed expression heard since its latest miss to its place in the catalog', () => {
    // m1 was heard in an earlier pass after it was missed: it waits in the catalog like any other card.
    const order = passOrder(pool([['m1', 500]], ['c1', 'm1', 'c2']), place({ m1: 600 }), false)!;
    expect(order).toMatchObject({ cards: ['c1', 'm1', 'c2'], missed: 0 });
  });

  it('brings an expression missed again in Study back to the front, even if this pass played it', () => {
    // c1 played in this pass at 1,200, then was missed in Study at 1,300.
    const order = passOrder(pool([['c1', 1_300]], ['c1', 'c2', 'c3']), place({ c1: 1_200, c2: 1_250 }), false)!;
    expect(order).toEqual({ cards: ['c2', 'c1', 'c3'], from: 1, passed: 1, fresh: false, missed: 1, missedAfter: 1 });
  });

  it('picks up at the expression it stopped on, after those already played', () => {
    const order = passOrder(pool([], ['a', 'b', 'c', 'd']), place({ a: 1_100, b: 1_200 }, 'c'), false)!;
    expect(order).toEqual({ cards: ['a', 'b', 'c', 'd'], from: 2, passed: 2, fresh: false, missed: 0, missedAfter: 0 });
    // Stopped part way through the first expression: it plays again, and Listen says it picks up.
    expect(passOrder(pool([], ['a', 'b']), place({}, 'a'), false)).toMatchObject({ from: 0, fresh: false });
  });

  it('plays the expression it stopped on before missed expressions that joined since', () => {
    const order = passOrder(pool([['x', 2_000]], ['a', 'b', 'c', 'd']), place({ a: 1_100 }, 'c'), false)!;
    expect(order).toMatchObject({ cards: ['a', 'c', 'x', 'b', 'd'], from: 1, missed: 1, missedAfter: 1 });
  });

  it('counts the missed expressions after the one it stopped on, which Shuffle can reorder (decision 0187)', () => {
    const misses: [string, number][] = [
      ['m1', 500],
      ['m2', 400],
      ['m3', 300]
    ];
    const order = passOrder(pool(misses, ['c1']), place({}, 'm2'), false)!;
    expect(order).toMatchObject({ cards: ['m2', 'm1', 'm3', 'c1'], missed: 3, missedAfter: 2 });
    // Stopped on the catalog with every missed expression heard: nothing to shuffle
    const heard = { m1: 1_100, m2: 1_200, m3: 1_300 };
    expect(passOrder(pool(misses, ['c1', 'c2']), place(heard, 'c1'), true)).toMatchObject({
      missed: 0,
      missedAfter: 0
    });
  });

  it('goes back to an expression already played when it stopped there after Previous', () => {
    const order = passOrder(pool([], ['a', 'b', 'c']), place({ a: 1_100, b: 1_200 }, 'a'), false)!;
    expect(order).toMatchObject({ cards: ['a', 'b', 'c'], from: 0, passed: 2 });
  });

  it('drops expressions that left the pool, played or not', () => {
    // b is hidden now, and c (where it stopped) is known by heart: the pass goes on with d.
    const order = passOrder(pool([], ['a', 'd']), place({ a: 1_100, b: 1_200 }, 'c'), false)!;
    expect(order).toEqual({ cards: ['a', 'd'], from: 1, passed: 1, fresh: false, missed: 0, missedAfter: 0 });
  });

  it('counts only what was heard after the pass began as played in it', () => {
    const order = passOrder(pool([], ['a', 'b']), place({ a: 900, b: START }), false)!;
    expect(order).toMatchObject({ cards: ['a', 'b'], passed: 0, fresh: true });
  });

  it('ends once every expression has played', () => {
    expect(passOrder(pool([], ['a', 'b']), place({ a: 1_100, b: 1_200 }), false)).toBeNull();
    expect(passOrder(pool([], []), place(), false)).toBeNull();
  });

  it('shuffles only the missed expressions, in an order the pass fixes', () => {
    const misses: [string, number][] = 'abcdefghij'.split('').map((id) => [id, 500]);
    const ordered = passOrder(pool(misses, ['z']), place(), false)!;
    const shuffled = passOrder(pool(misses, ['z']), place(), true)!;
    expect(ordered.cards).toEqual([...'abcdefghij'.split(''), 'z']);
    expect(shuffled.cards.slice(0, 10)).not.toEqual(ordered.cards.slice(0, 10));
    expect([...shuffled.cards.slice(0, 10)].sort()).toEqual(ordered.cards.slice(0, 10));
    expect(shuffled.cards.at(-1)).toBe('z');
    // The same pass gives the same order every time it is read.
    expect(passOrder(pool(misses, ['z']), place(), true)!.cards).toEqual(shuffled.cards);
  });
});

describe('Listen place', () => {
  it('marks what played or was passed with the time, and saves the expression playing', () => {
    const p = place();
    markHeard(p, ['a', 'b', 'c'], 0, 2, 5_000);
    expect(p.heard).toEqual({ a: 5_000, b: 5_000 });
    expect(placeOf(p, 'c', 6_000)).toEqual({ ...p, current: 'c', savedAt: 6_000 });
  });

  it('reads only a place it understands: one saved before decision 0099 starts a new pass', () => {
    expect(validPlace({ v: 2, passed: ['a'], current: 'b', savedAt: 1 })).toBeNull();
    expect(validPlace(null)).toBeNull();
    expect(validPlace({ v: 3, seed: 1, startedAt: 2, heard: { a: 3 }, current: 5, savedAt: 4 })).toEqual({
      v: 3,
      seed: 1,
      startedAt: 2,
      heard: { a: 3 },
      current: null,
      savedAt: 4
    });
  });
});

const miss = (cardId: string, lastMiss: number): Difficulty => ({ cardId, misses: 1, days: 1, lastMiss });

describe('the pass to play', () => {
  const source: ListenSource = {
    misses: [miss('m1', 500), miss('heart', 400), miss('silent', 300)],
    missedAt: new Map([['m1', 550]]),
    byHeart: new Set(['heart']),
    catalog: [
      { i: 'c1', d: 4 },
      { i: 'c2', d: 3 },
      { i: 'm1', d: 4 }
    ]
  };
  const playable = (id: string) => id !== 'silent';

  it('leaves out what is known by heart, and counts the missed expressions with no recordings', () => {
    const p = poolOf(source, 1, playable);
    expect(p.misses).toEqual([{ id: 'm1', missedAt: 550 }]);
    expect([...p.catalog].sort()).toEqual(['c1', 'c2', 'm1']);
    expect(missesLeftOut(source, playable)).toBe(1);
  });

  it('starts a new pass with a new seed when the saved one has played to its end', () => {
    const seeds = [11, 12];
    const seed = () => seeds.shift()!;
    const first = currentPass(source, null, false, playable, START, seed);
    expect(first.place.seed).toBe(11);
    expect(first.order.cards[0]).toBe('m1');
    const heard = { m1: 1_100, c1: 1_200, c2: 1_300 };
    const next = currentPass(source, { ...first.place, heard }, false, playable, 2_000, seed);
    expect(next.place).toMatchObject({ seed: 12, startedAt: 2_000, heard });
    // m1 was heard after its latest miss: it is no longer at the front.
    expect(next.order).toMatchObject({ fresh: true, missed: 0 });
    expect([...next.order.cards].sort()).toEqual(['c1', 'c2', 'm1']);
  });
});
