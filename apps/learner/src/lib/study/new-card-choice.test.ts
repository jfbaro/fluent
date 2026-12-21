import { topicOf, type Topic } from '@fluent/shared/catalog';
import { describe, expect, it } from 'vitest';
import type { CardState, MemoryState } from '../storage/db.ts';
import {
  expectedSuccess,
  LEVEL_RULES,
  rateFirstAnswer,
  shownBand,
  START_LEVEL,
  type Band,
  type Level
} from './level.ts';
import {
  bandsToTry,
  bandWeights,
  catalogGraded,
  catalogTopics,
  chooseNewCards,
  drawBand,
  keptTopics,
  withTopic,
  type Choosable
} from './new-card-choice.ts';
import { seededUnit } from '../seeded.ts';

const ALL_TOPICS: Topic[] = ['general', 'operations', 'legal'];
const NOW = new Date('2026-12-14T10:00:00Z').getTime();

/**
 * A catalog shaped like catalog v10: how many cards of each band each topic has, with basic and medium mostly
 * priority 2, difficult mostly priority 1, and categories in long runs
 */
const V10: Record<Band, [general: number, operations: number, legal: number]> = {
  1: [248, 44, 0],
  2: [657, 123, 1],
  3: [1108, 166, 42],
  4: [480, 177, 61]
};
function catalog(shape = V10, categories = 13): Choosable[] {
  const cards: Choosable[] = [];
  for (const band of [1, 2, 3, 4] as Band[]) {
    shape[band].forEach((size, topic) => {
      for (let n = 0; n < size; n++) {
        const i = `en-${band}${topic}${n.toString(16).padStart(14, '0')}`;
        const p = band <= 2 ? (n % 20 === 0 ? 1 : 2) : n % 3 === 0 ? 2 : 1;
        cards.push({ i, p, c: Math.floor((n / size) * categories), d: band, ...(topic ? { k: topic as 1 | 2 } : {}) });
      }
    });
  }
  return cards;
}

const studied = (id: string): CardState => ({ id, memory: { state: 2 } as MemoryState, hidden: false, updatedAt: 0 });
const bandOf = (cards: Choosable[]) => {
  const byId = new Map(cards.map((c) => [c.i, c]));
  return (id: string) => byId.get(id)!;
};

/**
 * A learner of true `ability` studying one new card at a time: each card is chosen at their current level and
 * answered as the chance at that ability says, with seeded draws so the run is the same every time
 */
function study(cards: Choosable[], ability: number, answers: number, seed = 'learner-a', topics = ALL_TOPICS) {
  const states = new Map<string, CardState>();
  const card = bandOf(cards);
  let level: Level = START_LEVEL;
  const trace: { id: string; band: Band; topic: Topic; level: Level }[] = [];
  for (let n = 0; n < answers; n++) {
    const [id] = chooseNewCards({ cards, seed, level, topics, states, count: 1 });
    if (!id) break;
    const band = card(id).d as Band;
    const knew = seededUnit(`${seed}:answer:${n}`) < expectedSuccess(ability, LEVEL_RULES.anchors[band]);
    level = rateFirstAnswer(level, band, knew ? 3 : 1, NOW + n * 60_000);
    states.set(id, studied(id));
    trace.push({ id, band, topic: topicOf(card(id)), level });
  }
  return trace;
}

describe('the bands new cards come from (decision 0082)', () => {
  it('centres a bell of width 180 on the level and adds up to 1', () => {
    const at1500 = bandWeights(1500);
    expect(Object.values(at1500).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(at1500[3]).toBeGreaterThan(0.5);
    expect(at1500[2]).toBeCloseTo(at1500[4], 12);
    const raw = (b: number) => Math.exp(-0.5 * ((b - 1250) / 180) ** 2);
    // A medium learner draws no basic card (decision 0189), so the bell is shared by the three bands above it
    const total = raw(1250) + raw(1500) + raw(1750);
    expect(bandWeights(1250)[2]).toBeCloseTo(raw(1250) / total, 12);
  });

  it('(e) draws basic only for a learner whose level is basic (decision 0189)', () => {
    const top = bandWeights(1950);
    expect(top[1]).toBe(0);
    expect(Object.values(top).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    const raw = (b: number) => Math.exp(-0.5 * ((b - 1950) / 180) ** 2);
    expect(top[4] / top[3]).toBeCloseTo(raw(1750) / raw(1500), 10);
    const draws = 40_000;
    let basic = 0;
    for (let n = 0; n < draws; n++) if (drawBand(top, seededUnit(`floor:${n}`)) === 1) basic++;
    expect(basic).toBe(0);
    // Where the shown level turns medium, basic stops
    expect(bandWeights(1125)[1]).toBe(0);
    expect(bandWeights(1124)[1]).toBeGreaterThan(0.3);
    expect(bandWeights(1000)[1], 'a basic learner gets mostly basic').toBeGreaterThan(0.6);
  });

  it('(e) brings no basic card to a C2 executive in real choices either', () => {
    const cards = catalog();
    const level: Level = { rating: 1950, cardsRated: 200, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const card = bandOf(cards);
    let basic = 0;
    const days = 300;
    for (let day = 0; day < days; day++) {
      const ids = chooseNewCards({
        cards,
        seed: `exec-${day}`,
        level,
        topics: ALL_TOPICS,
        states: new Map(),
        count: 10
      });
      basic += ids.filter((id) => card(id).d === 1).length;
    }
    expect(basic).toBe(0);
  });

  it('(f) falls back to the nearest band that has cards, the more likely first, then to ungraded cards', () => {
    const weights = bandWeights(1300);
    // Basic is never looked in for a medium learner, even as a fallback (decision 0189)
    expect(bandsToTry(2, weights)).toEqual([2, 3, 4, 0]);
    expect(bandsToTry(4, weights)).toEqual([4, 3, 2, 0]);
    expect(bandsToTry(1, bandWeights(1000))).toEqual([1, 2, 3, 4, 0]);
    const noMedium = catalog({ 1: [40, 0, 0], 2: [0, 0, 0], 3: [40, 0, 0], 4: [40, 0, 0] });
    const medium: Level = { rating: 1250, cardsRated: 50, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const ids = chooseNewCards({
      cards: noMedium,
      seed: 'learner-a',
      level: medium,
      topics: ALL_TOPICS,
      states: new Map(),
      count: 30
    });
    expect(ids).toHaveLength(30);
    const bands = ids.map((id) => bandOf(noMedium)(id).d);
    expect(
      bands.every((b) => b === 3),
      'the neighbour of medium above it, never basic'
    ).toBe(true);
    const onlyVeryDifficult = catalog({ 1: [0, 0, 0], 2: [0, 0, 0], 3: [0, 0, 0], 4: [5, 0, 0] });
    const basicLearner = { ...medium, rating: 900 };
    const few = chooseNewCards({
      cards: onlyVeryDifficult,
      seed: 'learner-a',
      level: basicLearner,
      topics: ALL_TOPICS,
      states: new Map(),
      count: 10
    });
    expect(few, 'every card once, then nothing more').toHaveLength(5);
    const ungraded = catalog().map(({ d: _d, ...card }) => card);
    expect(catalogGraded(ungraded)).toBe(false);
    expect(
      chooseNewCards({ cards: ungraded, seed: 'x', level: medium, topics: ALL_TOPICS, states: new Map(), count: 10 })
    ).toHaveLength(10);
  });
});

describe('choosing new cards (decision 0082)', () => {
  it('(a) places a new learner with 10 general cards drawn from the top, then opens every chosen topic', () => {
    const cards = catalog();
    const first = chooseNewCards({
      cards,
      seed: 'learner-a',
      level: START_LEVEL,
      topics: ALL_TOPICS,
      states: new Map(),
      count: 40
    });
    const card = bandOf(cards);
    expect(first.slice(0, 10).every((id) => topicOf(card(id)) === 'general')).toBe(true);
    expect(first.slice(0, 10).filter((id) => (card(id).d ?? 0) >= 3).length, 'mostly from the top').toBeGreaterThan(7);
    expect(
      first.slice(10).some((id) => topicOf(card(id)) !== 'general'),
      'specialized cards after placement'
    ).toBe(true);
    const trace = study(cards, 1250, 40);
    expect(trace.slice(0, 10).every((t) => t.topic === 'general')).toBe(true);
    expect(trace[9]!.level.cardsRated).toBe(10);
    expect(trace.slice(10).some((t) => t.topic !== 'general')).toBe(true);
  });

  it('(b) brings a learner who misses most first cards down to difficult or medium within the placement', () => {
    for (const seed of ['learner-a', 'learner-b', 'learner-c', 'learner-d']) {
      const trace = study(catalog(), 1150, 10, seed);
      const misses = trace.filter((t, n) => t.level.rating < (n ? trace[n - 1]!.level.rating : 1750)).length;
      expect(misses, seed).toBeGreaterThanOrEqual(6);
      expect([2, 3], seed).toContain(shownBand(trace.at(-1)!.level.rating));
    }
  });

  it('settles each learner at their level, and most new cards then come from it', () => {
    for (const [ability, band] of [
      [1000, 1],
      [1250, 2],
      [1500, 3],
      [1800, 4]
    ] as const) {
      const trace = study(catalog(), ability, 150, `settle-${ability}`);
      const settled = trace.slice(50);
      const shown = settled.filter((t) => shownBand(t.level.rating) === band).length;
      expect(shown / settled.length, `level ${band}`).toBeGreaterThan(0.85);
      const atLevel = settled.filter((t) => t.band === band).length;
      expect(atLevel / settled.length, `cards of band ${band}`).toBeGreaterThan(0.4);
    }
  });

  it('(c) keeps a C2 executive at very difficult across 400 new cards', () => {
    const trace = study(catalog(), 1950, 400, 'c2-exec');
    const afterPlacement = trace.slice(LEVEL_RULES.placementCards);
    expect(afterPlacement.every((t) => shownBand(t.level.rating) === 4)).toBe(true);
    expect(trace.filter((t) => t.band === 4).length / trace.length).toBeGreaterThan(0.5);
  });

  it('takes priority 1 before priority 2 within a band, and avoids the category just shown', () => {
    const cards = catalog({ 1: [0, 0, 0], 2: [0, 0, 0], 3: [400, 0, 0], 4: [0, 0, 0] }, 4);
    const level: Level = { rating: 1500, cardsRated: 30, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const ids = chooseNewCards({ cards, seed: 's', level, topics: ALL_TOPICS, states: new Map(), count: 100 });
    const card = bandOf(cards);
    const p1 = cards.filter((c) => c.p === 1).length;
    expect(ids.slice(0, p1).every((id) => card(id).p === 1)).toBe(true);
    const repeats = ids.slice(1).filter((id, n) => card(id).c === card(ids[n]!).c).length;
    expect(repeats).toBe(0);
  });

  it('never repeats a card, and leaves out studied, hidden and planned ones', () => {
    const cards = catalog();
    const level: Level = { rating: 1500, cardsRated: 30, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const all = chooseNewCards({ cards, seed: 's', level, topics: ALL_TOPICS, states: new Map(), count: 50 });
    expect(new Set(all).size).toBe(50);
    const states = new Map<string, CardState>([
      [all[0]!, studied(all[0]!)],
      [all[1]!, { id: all[1]!, memory: null, hidden: true, updatedAt: 0 }]
    ]);
    const next = chooseNewCards({
      cards,
      seed: 's',
      level,
      topics: ALL_TOPICS,
      states,
      count: 50,
      skip: new Set([all[2]!])
    });
    expect(next).not.toContain(all[0]);
    expect(next).not.toContain(all[1]);
    expect(next).not.toContain(all[2]);
  });

  it('gives the same cards for the same level and history, and others to another learner', () => {
    const cards = catalog();
    const choose = (seed: string, level: Level = START_LEVEL) =>
      chooseNewCards({ cards, seed, level, topics: ALL_TOPICS, states: new Map(), count: 10 });
    expect(choose('learner-a')).toEqual(choose('learner-a'));
    expect(
      chooseNewCards({
        cards: [...cards].reverse(),
        seed: 'learner-a',
        level: START_LEVEL,
        topics: ALL_TOPICS,
        states: new Map(),
        count: 10
      })
    ).toEqual(choose('learner-a'));
    expect(choose('learner-b')).not.toEqual(choose('learner-a'));
    const moved = rateFirstAnswer(START_LEVEL, 4, 1, NOW);
    expect(choose('learner-a', moved), 'an answer changes the cards still to come').not.toEqual(choose('learner-a'));
  });

  it('keeps to the topics the learner chose, placing on them when General is off', () => {
    const cards = catalog();
    const card = bandOf(cards);
    expect(catalogTopics(cards)).toEqual(new Set(ALL_TOPICS));
    const operations = chooseNewCards({
      cards,
      seed: 's',
      level: START_LEVEL,
      topics: ['operations'],
      states: new Map(),
      count: 30
    });
    expect(operations).toHaveLength(30);
    expect(operations.every((id) => topicOf(card(id)) === 'operations')).toBe(true);
    const twoTopics = study(cards, 1500, 60, 's', ['general', 'legal']);
    expect(twoTopics.every((t) => t.topic !== 'operations')).toBe(true);
    expect(twoTopics.slice(0, 10).every((t) => t.topic === 'general')).toBe(true);
  });

  it('turns topics on and off in the catalog order, and General always stays on (0451)', () => {
    expect(withTopic(['general', 'operations', 'legal'], 'operations', false)).toEqual(['general', 'legal']);
    expect(withTopic(['general', 'legal'], 'general', false)).toEqual(['general', 'legal']);
    expect(withTopic(['general', 'legal'], 'legal', false)).toEqual(['general']);
    expect(withTopic(['general'], 'operations', true)).toEqual(['general', 'operations']);
  });

  it('keeps the known topics a phone saved, and puts General back on where an older version turned it off (0451)', () => {
    expect(keptTopics(['legal', 'operations', 'legal'])).toEqual(['general', 'operations', 'legal']);
    expect(keptTopics(['legal', 'retired-topic'])).toEqual(['general', 'legal']);
    expect(keptTopics(undefined), 'a version from before topics had every topic').toEqual([
      'general',
      'operations',
      'legal'
    ]);
    expect(keptTopics([])).toEqual(['general']);
    expect(keptTopics(['general', 'operations', 'legal'])).toEqual(['general', 'operations', 'legal']);
  });

  it('is fast: a day of new cards from a 20,000-card catalog, half of it studied, in well under a frame', () => {
    const big = catalog({ 1: [2000, 400, 0], 2: [4000, 800, 100], 3: [6000, 1200, 400], 4: [3500, 1200, 400] });
    const states = new Map<string, CardState>();
    big.forEach((c, n) => n % 2 === 0 && states.set(c.i, studied(c.i)));
    const level: Level = { rating: 1500, cardsRated: 300, recalibrationRemaining: 0, lastCalibratedAt: NOW };
    const choose = () => chooseNewCards({ cards: big, seed: 'fast', level, topics: ALL_TOPICS, states, count: 20 });
    choose(); // sorts the catalog for this learner once
    const start = performance.now();
    for (let n = 0; n < 20; n++) choose();
    const msPerChoice = (performance.now() - start) / 20;
    expect(msPerChoice).toBeLessThan(16);
  });
});

it('extra rounds can reach 1,000 cards and the last partial round across topics, leaving hidden cards alone', () => {
  const cards = catalog().slice(0, 1004);
  const states = new Map<string, CardState>();
  states.set(cards[0]!.i, { id: cards[0]!.i, memory: null, hidden: true, updatedAt: NOW });
  const choice = { cards, states, topics: ['legal'] as const, level: START_LEVEL, seed: 'rounds', count: 10 };
  for (let i = 0; i < 101; i++) {
    const ids = chooseNewCards({ ...choice, extra: true });
    expect(ids).toHaveLength(i === 100 ? 3 : 10);
    for (const id of ids) {
      expect(states.has(id)).toBe(false);
      states.set(id, studied(id));
    }
  }
  expect(chooseNewCards({ ...choice, extra: true })).toEqual([]);
});

it('an advanced learner can still ask for the last basic card', () => {
  const cards = catalog()
    .filter((c) => c.d === 1)
    .slice(0, 1);
  expect(cards).toHaveLength(1);
  const input = {
    cards,
    level: { ...START_LEVEL, rating: 1900 },
    topics: ALL_TOPICS,
    states: new Map<string, CardState>(),
    count: 1,
    seed: 'last'
  };
  expect(chooseNewCards(input)).toEqual([]);
  expect(chooseNewCards({ ...input, extra: true })).toEqual([cards[0]!.i]);
});
