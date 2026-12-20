import { describe, expect, it } from 'vitest';
import { difficulties } from '../study/difficulty.ts';
import { catalogOrder, HARD_ONLY, listenList, listenUnlock, ratingFacts, seededShuffle } from './listen-selection.ts';

type Grade = 1 | 3 | 4;
interface R {
  id: number;
  cardId: string;
  grade: Grade;
  at: number;
  day: string;
}

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 13, 12);
const dayKey = (n: number) => new Date(T0 - n * DAY).toISOString().slice(0, 10);

/**
 * History from vectors of first grades per rated day, newest first, as in the handoff's acceptance list:
 * [1, 3] is a miss today and a success yesterday.
 */
function history(cards: Record<string, Grade[]>, missAt: Record<string, number> = {}): R[] {
  let id = 0;
  const out: R[] = [];
  for (const [cardId, grades] of Object.entries(cards)) {
    grades.forEach((grade, daysAgo) => {
      out.push({ id: ++id, cardId, grade, day: dayKey(daysAgo), at: (missAt[cardId] ?? T0) - daysAgo * DAY });
    });
  }
  return out;
}

const all = () => true;
const ids = (list: { cardId: string }[]) => list.map((d) => d.cardId);

describe("Listen unlock (L01, the owner's rule)", () => {
  it('opens once five visible catalog cards have a recent miss, and closes again when one goes', () => {
    const four = history({ a: [1], b: [1, 3], c: [3, 1], d: [1, 1], e: [3, 3, 4] });
    expect(listenUnlock(listenList(four, all))).toEqual({ have: 4, unlocked: false });
    const five = history({ a: [1], b: [1, 3], c: [3, 1], d: [1, 1], e: [3, 3, 4], f: [3, 3, 3, 3, 1] });
    expect(listenUnlock(listenList(five, all))).toEqual({ have: 5, unlocked: true });
    // Undo deletes the review that made the fifth: closed again.
    expect(listenUnlock(listenList(five.slice(0, -1), all)).unlocked).toBe(false);
    // Hiding one of the five closes it too, as hidden cards never play.
    expect(listenUnlock(listenList(five, (id) => id !== 'a')).unlocked).toBe(false);
  });

  it('never counts personal expressions and caps the progress it shows', () => {
    const rows = history({ a: [1], b: [1], c: [1], d: [1], 'u-1': [1], 'u-2': [1] });
    expect(listenUnlock(listenList(rows, (id) => !id.startsWith('u-')))).toEqual({ have: 4, unlocked: false });
    const many = history(Object.fromEntries('abcdefgh'.split('').map((c) => [c, [1] as Grade[]])));
    expect(listenUnlock(listenList(many, all))).toEqual({ have: 5, unlocked: true });
  });
});

describe('Listen list', () => {
  it('drops cards without a recent miss, even with an old one (L02)', () => {
    const rows = history({ a: [3, 4, 3, 3, 3, 1], b: [4, 3], c: [3, 3], d: [3], e: [4] });
    expect(listenList(rows, all)).toEqual([]);
  });

  it('samples the first rating of each day, by time then by the order it was saved (L03)', () => {
    const today = dayKey(0);
    const rows: R[] = [
      { id: 3, cardId: 'a', grade: 1, at: T0 + 2000, day: today },
      { id: 1, cardId: 'a', grade: 3, at: T0, day: today },
      { id: 2, cardId: 'a', grade: 1, at: T0 + 1000, day: today },
      { id: 5, cardId: 'b', grade: 3, at: T0, day: today },
      { id: 4, cardId: 'b', grade: 1, at: T0, day: today }
    ];
    const d = Object.fromEntries(difficulties(rows, all).map((x) => [x.cardId, x]));
    expect(d.a).toMatchObject({ misses: 0, days: 1 });
    expect(d.b).toMatchObject({ misses: 1, days: 1 });
    // Insertion order makes no difference.
    expect(difficulties([...rows].reverse(), all)).toEqual(expect.arrayContaining(Object.values(d)));
  });

  it('uses the latest five rated days, whatever the gaps between them (L04)', () => {
    const rows = history({ a: [3, 3, 3, 3, 3, 1, 1, 1] });
    expect(difficulties(rows, all)[0]).toMatchObject({ misses: 0, days: 5 });
    const sparse = history({ b: [1] }).concat(history({ b: [3] }).map((r) => ({ ...r, id: 9, day: dayKey(40) })));
    expect(difficulties(sparse, all)[0]).toMatchObject({ misses: 1, days: 2 });
  });

  it('plays the worked example hardest first, D, F, C, B, A, and leaves E out (L05)', () => {
    const rows = history({
      A: [1, 3, 3, 3, 3],
      B: [1, 1, 3, 4, 3],
      C: [1, 3],
      D: [1, 1, 1, 3, 3],
      E: [4, 3, 3],
      F: [1, 1, 3, 3]
    });
    expect(ids(listenList(rows, all))).toEqual(['D', 'F', 'C', 'B', 'A']);
  });

  it('keeps every card with a recent miss, hundreds included, hardest first (L06, decision 0071)', () => {
    const cards = 'ABCDEFGHIJKL'.split('');
    const missAt = Object.fromEntries(cards.map((c, i) => [c, T0 + i * 1000]));
    const rows = history(Object.fromEntries(cards.map((c) => [c, [1, 3, 3, 3, 3] as Grade[]])), missAt);
    expect(ids(listenList(rows, all))).toEqual('LKJIHGFEDCBA'.split(''));
    const many = Array.from({ length: 400 }, (_, i) => `c${String(i).padStart(3, '0')}`);
    const misses = history(Object.fromEntries(many.map((c, i) => [c, (i % 2 ? [1, 3] : [1]) as Grade[]])));
    const list = ids(listenList(misses, all));
    expect(list).toHaveLength(400);
    // Missed on every sampled day comes before missed on one day of two.
    expect(list.slice(0, 200).every((c) => Number(c.slice(1)) % 2 === 0)).toBe(true);
  });

  it('breaks a full tie by card ID, whatever the input order (L07)', () => {
    const cards = 'ABCDEFGHIJKL'.split('');
    const rows = history(Object.fromEntries(cards.map((c) => [c, [1, 3, 3, 3, 3] as Grade[]])));
    expect(ids(listenList(rows, all))).toEqual('ABCDEFGHIJKL'.split(''));
    expect(ids(listenList([...rows].reverse(), all))).toEqual('ABCDEFGHIJKL'.split(''));
  });

  it('never pads: hidden, retired and personal cards stay out and one card is a list (L08)', () => {
    const rows = history({ a: [1], hidden: [1], retired: [1], 'u-x': [1] });
    const eligible = (id: string) => id === 'a';
    expect(ids(listenList(rows, eligible))).toEqual(['a']);
    expect(listenList([], eligible)).toEqual([]);
  });
});

describe('Listen catalog order (decision 0099)', () => {
  // The catalog's own mix: 718 very difficult, 1,321 difficult, 847 medium and 346 basic cards
  const catalog = [
    ...Array.from({ length: 718 }, (_, k) => ({ i: `vd${k}`, d: 4 as const })),
    ...Array.from({ length: 1321 }, (_, k) => ({ i: `d${k}`, d: 3 as const })),
    ...Array.from({ length: 847 }, (_, k) => ({ i: `m${k}`, d: 2 as const })),
    ...Array.from({ length: 346 }, (_, k) => ({ i: `b${k}`, d: 1 as const }))
  ];
  const easy = (id: string) => id.startsWith('m') || id.startsWith('b');

  it('plays every card once, only very difficult and difficult ones for the first 30%', () => {
    const order = catalogOrder(catalog, 42);
    expect(order).toHaveLength(catalog.length);
    expect(new Set(order).size).toBe(catalog.length);
    const cut = Math.floor(order.length * HARD_ONLY);
    expect(order.slice(0, cut).filter(easy)).toEqual([]);
  });

  it('then brings easier cards in a few at first and more and more toward the end', () => {
    const order = catalogOrder(catalog, 42);
    const share = (from: number, to: number) => {
      const part = order.slice(Math.floor(order.length * from), Math.floor(order.length * to));
      return part.filter(easy).length / part.length;
    };
    // Just after 30%, about one in fifteen; by the last tenth, nearly all.
    expect(share(0.3, 0.4)).toBeGreaterThan(0.03);
    expect(share(0.3, 0.4)).toBeLessThan(0.12);
    expect(share(0.5, 0.6)).toBeGreaterThan(share(0.3, 0.4));
    expect(share(0.7, 0.8)).toBeGreaterThan(share(0.5, 0.6));
    expect(share(0.9, 1)).toBeGreaterThan(0.8);
  });

  it('mixes very difficult and difficult cards from the start, in an order the seed fixes', () => {
    const order = catalogOrder(catalog, 42);
    const first = order.slice(0, 100);
    expect(first.some((id) => id.startsWith('vd'))).toBe(true);
    expect(first.some((id) => id.startsWith('d'))).toBe(true);
    expect(catalogOrder(catalog, 42)).toEqual(order);
    expect(catalogOrder(catalog, 43)).not.toEqual(order);
  });

  it('keeps the order of the cards left when some leave the catalog', () => {
    const order = catalogOrder(catalog, 7);
    const fewer = catalogOrder(
      catalog.filter((c) => c.i !== order[0] && c.i !== order[5]),
      7
    );
    expect(fewer.filter((id) => !easy(id))).toEqual(
      order.filter((id) => !easy(id) && id !== order[0] && id !== order[5])
    );
  });

  it('copes with a catalog of only one kind, or none', () => {
    expect(catalogOrder([{ i: 'a', d: 1 }, { i: 'b' }], 1).sort()).toEqual(['a', 'b']);
    expect(catalogOrder([{ i: 'a', d: 4 }], 1)).toEqual(['a']);
    expect(catalogOrder([], 1)).toEqual([]);
  });

  it('shuffles the same way for the same seed', () => {
    expect(seededShuffle(['a', 'b', 'c', 'd'], 3)).toEqual(seededShuffle(['d', 'c', 'b', 'a'], 3));
  });
});

describe('Listen rating facts', () => {
  it('finds each card’s latest miss, at any rating of the day', () => {
    const rows = history({ a: [1, 3], b: [3] });
    rows.push({ id: 99, cardId: 'a', grade: 1, at: T0 + 5000, day: dayKey(0) });
    const { missedAt } = ratingFacts(rows);
    expect(missedAt.get('a')).toBe(T0 + 5000);
    expect(missedAt.has('b')).toBe(false);
  });

  it('leaves a card out while its latest rating is Mastered', () => {
    const rows = history({ a: [4, 1], b: [1, 4], c: [3] });
    expect([...ratingFacts(rows).byHeart]).toEqual(['a']);
  });
});

describe('Listen puts the harder cards first among equal misses (R410)', () => {
  it('plays very difficult cards before difficult ones when each was missed once, and keeps the record first', () => {
    const band: Record<string, number> = { easy: 2, hard: 3, vhard: 4, chronic: 2 };
    // easy, hard and vhard were each missed once, easy most recently; chronic was missed on three of three days.
    const reviews = history(
      { easy: [1], hard: [1], vhard: [1], chronic: [1, 1, 1] },
      { easy: T0, hard: T0 - 1000, vhard: T0 - 2000, chronic: T0 - 5000 }
    );
    const withBand = listenList(reviews, all, (id) => band[id] ?? 0);
    expect(ids(withBand)).toEqual(['chronic', 'vhard', 'hard', 'easy']);
    // Without the catalog's band the latest miss decides, as before.
    expect(ids(listenList(reviews, all))).toEqual(['chronic', 'easy', 'hard', 'vhard']);
  });
});
