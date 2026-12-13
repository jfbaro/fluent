import { describe, expect, it } from 'vitest';
import { EARLY_CARDS, HARD_EVERY, hash32, newCardOrder } from './new-card-order.ts';

/** A catalog shaped like the real one: long runs of one category, mostly priority 1 */
function catalog(
  size: number,
  {
    categories = 12,
    priority2From = Infinity,
    difficulty = (_n: number): 0 | 1 | 2 | 3 => 0
  }: { categories?: number; priority2From?: number; difficulty?: (n: number) => 0 | 1 | 2 | 3 } = {}
) {
  return Array.from({ length: size }, (_, n) => {
    const d = difficulty(n);
    return {
      i: `en-${n.toString(16).padStart(16, '0')}`,
      p: n >= priority2From ? 2 : 1,
      c: Math.floor((n / size) * categories),
      ...(d ? { d } : {})
    };
  });
}

describe('new-card order', () => {
  it('gives every card exactly once, in an order of its own for each learner that never changes', () => {
    const cards = catalog(2719);
    const a = newCardOrder(cards, 'learner-a');
    expect(a).toHaveLength(cards.length);
    expect(new Set(a).size).toBe(cards.length);
    expect(newCardOrder([...cards].reverse(), 'learner-a'), 'the file order does not matter').toEqual(a);
    const b = newCardOrder(cards, 'learner-b');
    expect(b).not.toEqual(a);
    expect(a.slice(0, 10), 'not the file order').not.toEqual(cards.slice(0, 10).map((c) => c.i));
  });

  it('mixes the categories: the first cards come from many of them and two of one never meet while others are left', () => {
    const cards = catalog(2719);
    const category = new Map(cards.map((c) => [c.i, c.c]));
    const order = newCardOrder(cards, 'learner-a').map((id) => category.get(id));
    expect(new Set(order.slice(0, 20)).size).toBeGreaterThan(6);
    const neighbours = order.slice(0, 2000).filter((c, n) => n > 0 && c === order[n - 1]);
    expect(neighbours).toEqual([]);
  });

  it('keeps every priority 1 card before priority 2 cards', () => {
    const cards = catalog(300, { priority2From: 250 });
    const priority = new Map(cards.map((c) => [c.i, c.p]));
    const order = newCardOrder(cards, 'learner-a').map((id) => priority.get(id));
    expect(order.slice(0, 250).every((p) => p === 1)).toBe(true);
  });

  it('lets a card added to the catalog later take a place without moving the others', () => {
    // One category each, so mixing categories moves nothing and only the shuffle decides
    const cards = catalog(200, { categories: 200 });
    const before = newCardOrder(cards, 'learner-a');
    const added = { i: 'en-ffffffffffffffff', p: 1, c: 999 };
    const after = newCardOrder([...cards, added], 'learner-a');
    expect(after.filter((id) => id !== added.i)).toEqual(before);
  });

  it('makes every third of the first new cards a very hard one, then lets the rest fall where the shuffle puts them', () => {
    const cards = catalog(2719, { difficulty: (n) => (n % 20 === 0 ? 3 : n % 7 === 0 ? 2 : 1) });
    const veryHard = new Set(cards.filter((c) => c.d === 3).map((c) => c.i));
    const order = newCardOrder(cards, 'learner-a');
    const slots = order.slice(0, EARLY_CARDS).filter((_, n) => n % HARD_EVERY === 1);
    expect(slots.filter((id) => veryHard.has(id)).length).toBeGreaterThanOrEqual(slots.length - 1);
    expect(new Set(order).size).toBe(cards.length);
  });

  it('takes hard ones when the very hard run out, and uses the few there are', () => {
    const cards = catalog(500, { difficulty: (n) => (n === 7 ? 3 : n === 400 ? 2 : 0) });
    const order = newCardOrder(cards, 'learner-a');
    expect(order.slice(0, 2 * HARD_EVERY)).toEqual(expect.arrayContaining([cards[7]!.i, cards[400]!.i]));
    expect(new Set(order).size).toBe(cards.length);
  });

  it('hashes the same text the same way, and close texts far apart', () => {
    expect(hash32('a:en-1')).toBe(hash32('a:en-1'));
    expect(Math.abs(hash32('a:en-1') - hash32('a:en-2'))).toBeGreaterThan(1000);
  });
});
