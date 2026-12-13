import { describe, expect, it } from 'vitest';
import { passOrder, placeOf, type PassPlace } from './listen-pass.ts';

const place = (passed: string[], current: string | null = null): PassPlace => ({ v: 2, passed, current, savedAt: 0 });

describe('Listen pass (decision 0071)', () => {
  it('starts a new pass from the hardest when nothing was played', () => {
    expect(passOrder(['a', 'b', 'c'], null)).toEqual({ cards: ['a', 'b', 'c'], from: 0, passed: 0, fresh: true });
    expect(passOrder(['a', 'b', 'c'], place([]))).toMatchObject({ from: 0, fresh: true });
  });

  it('picks up at the expression it stopped on, after those already played', () => {
    expect(passOrder(['a', 'b', 'c', 'd'], place(['a', 'b'], 'c'))).toEqual({
      cards: ['a', 'b', 'c', 'd'],
      from: 2,
      passed: 2,
      fresh: false
    });
    // Stopped part way through the first expression: it plays again, and Listen says it picks up.
    expect(passOrder(['a', 'b'], place([], 'a'))).toEqual({ cards: ['a', 'b'], from: 0, passed: 0, fresh: false });
  });

  it('lets an expression that joined since take its place among those left, hardest first', () => {
    // x was missed since and is now the hardest: it plays before c and d, after the one the pass stopped on.
    expect(passOrder(['x', 'a', 'b', 'c', 'd'], place(['a', 'b'], 'c'))).toMatchObject({
      cards: ['a', 'b', 'c', 'x', 'd'],
      from: 2
    });
    expect(passOrder(['x', 'a', 'b', 'c'], place(['a', 'b']))).toMatchObject({ cards: ['a', 'b', 'x', 'c'], from: 2 });
  });

  it('drops expressions that left the playlist, played or not', () => {
    // b is remembered now, and c (where it stopped) was hidden: the pass goes on with d.
    expect(passOrder(['a', 'd'], place(['a', 'b'], 'c'))).toEqual({
      cards: ['a', 'd'],
      from: 1,
      passed: 1,
      fresh: false
    });
  });

  it('goes back to an expression already played when it stopped there after Previous', () => {
    expect(passOrder(['a', 'b', 'c'], place(['a', 'b'], 'a'))).toMatchObject({
      cards: ['a', 'b', 'c'],
      from: 0,
      passed: 2
    });
  });

  it('begins a new pass once every expression has played', () => {
    expect(passOrder(['a', 'b'], place(['a', 'b']))).toEqual({ cards: ['a', 'b'], from: 0, passed: 0, fresh: true });
    expect(passOrder(['a', 'b'], place(['a', 'b'], 'gone'))).toMatchObject({ from: 0, fresh: true });
  });

  it('ignores a saved place it does not understand', () => {
    const old = { v: 1, cards: ['a', 'b'], track: 1 } as unknown as PassPlace;
    expect(passOrder(['a', 'b'], old)).toMatchObject({ from: 0, fresh: true });
  });

  it('saves what played before the furthest expression reached and the one playing', () => {
    expect(placeOf(['a', 'b', 'c', 'd'], 3, 1, 5)).toEqual({ v: 2, passed: ['a', 'b', 'c'], current: 'b', savedAt: 5 });
    expect(placeOf(['a'], 0, -1, 5)).toEqual({ v: 2, passed: [], current: null, savedAt: 5 });
  });
});
