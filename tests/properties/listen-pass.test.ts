/**
 * Properties of Listen's pass (decisions 0071 and 0099): a pass plays every expression it can once, missed expressions
 * not heard since their miss first, and picks up where it stopped, however often the learner stops, turns Shuffle on
 * or off, misses an expression again in Study or hides one. Played against the rule as the decisions state it.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../apps/learner/src/lib/study/difficulty.ts';
import {
  currentPass,
  markHeard,
  placeOf,
  validPlace,
  type ListenSource,
  type PassPlace
} from '../../apps/learner/src/lib/listen/listen-pass.ts';
import {
  catalogOrder,
  listenList,
  seededShuffle,
  type CatalogEntry
} from '../../apps/learner/src/lib/listen/listen-selection.ts';
import { runs } from './property-runs.ts';

const T0 = Date.UTC(2026, 4, 1);
const id = fc.integer({ min: 0, max: 40 }).map((n) => `e${n}`);

const catalog = fc.uniqueArray(
  fc.record({ i: id, d: fc.option(fc.constantFrom<1 | 2 | 3 | 4>(1, 2, 3, 4), { nil: undefined }) }),
  { selector: (c) => c.i, minLength: 1, maxLength: 30 }
);

/** What the learner does between two looks at the pass */
const step = fc.oneof(
  { weight: 6, arbitrary: fc.record({ kind: fc.constant('play' as const), count: fc.integer({ min: 1, max: 6 }) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('shuffle' as const) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('miss' as const), pick: fc.nat() }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('leave' as const), pick: fc.nat() }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('away' as const), days: fc.integer({ min: 0, max: 30 }) }) }
);

describe('a Listen pass', () => {
  it('plays each expression once, a missed one again only after a new miss, and every one before a new pass (C-LISTEN-03)', async () => {
    await fc.assert(
      fc.asyncProperty(
        catalog,
        fc.array(fc.nat(), { maxLength: 8 }),
        fc.boolean(),
        fc.array(step, { minLength: 1, maxLength: 60 }),
        fc.array(fc.integer({ min: 0, max: 0x7fff_fffe }), { minLength: 1, maxLength: 4 }),
        async (entries, missPicks, startShuffled, steps, seeds) => {
          let now = T0;
          let shuffle = startShuffled;
          let seedNo = 0;
          const seed = () => seeds[seedNo++ % seeds.length]!;
          const pool = new Map<string, CatalogEntry>(entries.map((e) => [e.i, e]));
          const missedAt = new Map<string, number>();
          for (const p of missPicks) missedAt.set(entries[p % entries.length]!.i, T0 - 1000 * (p + 1));
          const source = (): ListenSource => {
            const misses: Difficulty[] = [...missedAt]
              .filter(([i]) => pool.has(i))
              .map(([cardId, lastMiss]) => ({ cardId, misses: 1, days: 1, lastMiss }));
            return { misses, missedAt, byHeart: new Set(), catalog: [...pool.values()] };
          };
          let saved: PassPlace | null = null;
          /** Plays in the current pass, and the misses that allow one more */
          let played = new Map<string, number>();
          let allowed = new Map<string, number>();
          let passStart = -1;
          for (const s of steps) {
            now += 1000;
            const { place, order } = currentPass(source(), saved, shuffle, () => true, now, seed);
            if (place.startedAt !== passStart) {
              // A new pass began: the one before had played everything it could
              if (passStart >= 0)
                for (const i of pool.keys()) expect(played.has(i), `${i} played before the new pass`).toBe(true);
              passStart = place.startedAt;
              played = new Map();
              allowed = new Map();
            }
            const { cards, from, passed } = order;
            expect(new Set(cards).size).toBe(cards.length);
            expect(from >= 0 && from <= passed && passed <= cards.length).toBe(true);
            for (const i of cards) expect(pool.has(i)).toBe(true);
            // It picks up on the expression it stopped on
            if (place.current !== null && cards.includes(place.current)) expect(cards[from]).toBe(place.current);
            // Missed expressions not heard since wait at the front of what is left, the one playing aside
            const waiting = [...missedAt]
              .filter(([i, at]) => pool.has(i) && (place.heard[i] ?? 0) < at)
              .map(([i]) => i);
            const rest = cards.slice(passed).filter((i) => i !== place.current);
            const front = new Set(rest.slice(0, waiting.filter((i) => i !== place.current).length));
            for (const i of waiting)
              if (i !== place.current) expect(front.has(i), `${i} missed, at the front`).toBe(true);
            if (s.kind === 'play') {
              const to = Math.min(cards.length, from + s.count);
              for (const i of cards.slice(from, to)) {
                const n = (played.get(i) ?? 0) + 1;
                expect(n, `${i} played again in one pass`).toBeLessThanOrEqual(1 + (allowed.get(i) ?? 0));
                played.set(i, n);
              }
              // Each expression takes a while to play: what it marks is heard after the pass began
              now += 20_000 * (to - from);
              markHeard(place, cards, from, to, now);
              saved = placeOf(place, cards[to] ?? null, now);
            } else {
              saved = placeOf(place, cards[from] ?? null, now);
              if (s.kind === 'shuffle') shuffle = !shuffle;
              else if (s.kind === 'away') now += s.days * 86_400_000;
              else if (s.kind === 'miss' || s.kind === 'leave') {
                const ids = [...pool.keys()];
                if (ids.length === 0) continue;
                const target = ids[s.pick % ids.length]!;
                if (s.kind === 'miss') {
                  missedAt.set(target, now);
                  if (played.has(target)) allowed.set(target, (allowed.get(target) ?? 0) + 1);
                } else if (ids.length > 1) pool.delete(target);
              }
            }
          }
        }
      ),
      runs(150)
    );
  });

  it('a saved place this version cannot read starts a new pass instead of breaking Listen', async () => {
    const saved = fc.oneof(
      fc.jsonValue(),
      fc.record(
        {
          v: fc.constantFrom(2, 3, '3'),
          seed: fc.oneof(fc.integer(), fc.double(), fc.string()),
          startedAt: fc.oneof(fc.integer(), fc.constant(Number.NaN)),
          heard: fc.oneof(fc.dictionary(fc.string(), fc.integer()), fc.constant(null), fc.string()),
          current: fc.oneof(fc.string(), fc.integer(), fc.constant(null)),
          savedAt: fc.oneof(fc.integer(), fc.string())
        },
        { requiredKeys: [] }
      )
    );
    await fc.assert(
      fc.asyncProperty(saved, async (value) => {
        const place = validPlace(value);
        if (place === null) return;
        expect(place.v).toBe(3);
        expect(Number.isFinite(place.seed) && Number.isFinite(place.startedAt)).toBe(true);
        expect(typeof place.heard).toBe('object');
        expect(place.current === null || typeof place.current === 'string').toBe(true);
        expect(Number.isFinite(place.savedAt)).toBe(true);
      }),
      runs(500)
    );
  });
});

describe('the catalog part of a pass (decision 0099)', () => {
  it('holds every expression once, starts with only the hard ones, and the same seed gives the same order', async () => {
    await fc.assert(
      fc.asyncProperty(catalog, fc.integer({ min: 0, max: 0x7fff_ffff }), async (entries, seed) => {
        const order = catalogOrder(entries, seed);
        expect([...order].sort()).toEqual(entries.map((e) => e.i).sort());
        expect(catalogOrder([...entries].reverse(), seed)).toEqual(order);
        const hard = new Set(entries.filter((e) => (e.d ?? 0) >= 3).map((e) => e.i));
        const n = order.length;
        let hardLeft = hard.size;
        for (let k = 0; k < n; k++) {
          // The first 30% plays only very difficult and difficult cards, while there are any
          if ((k + 1) / n <= 0.3 && hardLeft > 0) expect(hard.has(order[k]!)).toBe(true);
          if (hard.has(order[k]!)) hardLeft--;
        }
        // Each part keeps the order its seed fixes
        expect(order.filter((i) => hard.has(i))).toEqual(seededShuffle([...hard], seed));
        expect(order.filter((i) => !hard.has(i))).toEqual(
          seededShuffle(
            entries.filter((e) => !hard.has(e.i)).map((e) => e.i),
            seed
          )
        );
      }),
      runs(300)
    );
  });
});

describe('the missed expressions of a pass (decisions 0099 and 0410)', () => {
  it('come worst record first, then the harder card, then the latest miss, each once, whatever the history (C-LISTEN-03)', async () => {
    const rating = fc.record({
      cardId: id,
      grade: fc.constantFrom(1, 3, 4),
      at: fc.integer({ min: 0, max: 20 * 24 }).map((hours) => T0 + hours * 3_600_000)
    });
    await fc.assert(
      fc.asyncProperty(fc.array(rating, { maxLength: 120 }), catalog, async (ratings, entries) => {
        const history = ratings.map((r, n) => ({ ...r, id: n + 1, day: new Date(r.at).toISOString().slice(0, 10) }));
        const bands = new Map(entries.map((e) => [e.i, e.d ?? 0]));
        const band = (card: string) => bands.get(card) ?? 0;
        const list = listenList(history, (card) => bands.has(card), band);
        // The same expressions as without the catalog's difficulty: it changes the order and nothing else
        const cards = list.map((d) => d.cardId);
        expect([...cards].sort()).toEqual(
          listenList(history, (card) => bands.has(card))
            .map((d) => d.cardId)
            .sort()
        );
        expect(new Set(cards).size).toBe(cards.length);
        for (let k = 1; k < list.length; k++) {
          const [a, b] = [list[k - 1]!, list[k]!];
          const record = b.misses * a.days - a.misses * b.days || b.misses - a.misses;
          expect(record).toBeLessThanOrEqual(0);
          if (record < 0) continue;
          expect(band(a.cardId)).toBeGreaterThanOrEqual(band(b.cardId));
          if (band(a.cardId) === band(b.cardId)) expect(a.lastMiss).toBeGreaterThanOrEqual(b.lastMiss);
        }
      }),
      runs(300)
    );
  });
});
