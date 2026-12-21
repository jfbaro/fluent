/**
 * Which catalog cards a learner gets as new cards (docs/decisions/0082-new-cards-at-the-learners-level.md).
 *
 * Each new card first draws a difficulty band from a bell centred on the learner's level (lib/study/level.ts), so most new
 * cards sit at the level and some just above or below it. Basic cards come new only to a learner whose level is basic
 * (decision 0189): Fluent is for advanced speakers, and the Library still holds them.
 * Then it takes the next card of that band in the learner's own order: priority 1 before priority 2, shuffled with
 * the account as the seed (decision 0070), and not of the category just shown while another one can come. A band
 * with nothing left gives way to the nearest band that has cards. While the first answers still place the learner,
 * cards come from the general topic only, so specialized jargon does not skew the placement.
 *
 * The draws use seeded numbers keyed by the account and the number of first answers, so a plan made again with the
 * same level gives the same cards, and an answer that moves the level changes the cards still to come.
 */
import { TOPICS, topicOf, type CardRecord, type Topic } from '@fluent/shared/catalog';
import type { CardState } from '../storage/db.ts';
import { BANDS, LEVEL_RULES, shownBand, type Band, type Level } from './level.ts';
import { hash32, seededUnit } from '../seeded.ts';

/** The numbers of decision 0082 for choosing bands */
export const NEW_CARD_RULES = {
  /** The width of the bell, in rating points */
  spread: 180
} as const;

export type Choosable = Pick<CardRecord, 'i' | 'p' | 'c' | 'd' | 'k'>;

/**
 * The chance of each band for a learner at `rating`: `exp(-0.5 * ((anchor - rating) / spread) ** 2)`, made to add up
 * to 1. Basic is 0 unless the learner's level is basic (decision 0189).
 */
export function bandWeights(rating: number): Record<Band, number> {
  const basicLevel = shownBand(rating) === 1;
  const raw = BANDS.map((b) =>
    b === 1 && !basicLevel ? 0 : Math.exp(-0.5 * ((LEVEL_RULES.anchors[b] - rating) / NEW_CARD_RULES.spread) ** 2)
  );
  const total = raw.reduce((sum, w) => sum + w, 0);
  const [basic, medium, difficult, veryDifficult] = raw.map((w) => w / total);
  return { 1: basic!, 2: medium!, 3: difficult!, 4: veryDifficult! };
}

/** The band that `draw`, a number from 0 to 1, falls in */
export function drawBand(weights: Record<Band, number>, draw: number): Band {
  let sum = 0;
  for (const band of BANDS) {
    sum += weights[band];
    if (draw < sum) return band;
  }
  return 4;
}

/**
 * Where to look for a card of `band`: the band itself, then the others nearest first (the more likely of two at the
 * same distance first), and last the cards the catalog does not grade (0). A band that cannot be drawn (basic, for a
 * learner above it) is never looked in.
 */
export function bandsToTry(band: Band, weights: Record<Band, number>): (Band | 0)[] {
  const others = BANDS.filter((b) => b !== band && weights[b] > 0).sort(
    (a, b) => Math.abs(a - band) - Math.abs(b - band) || weights[b] - weights[a]
  );
  return [band, ...others, 0];
}

/** One learner's catalog: the cards of each band (0 for ungraded), in priority order, shuffled within a priority */
interface Ladder {
  cards: readonly Choosable[];
  seed: string;
  bands: Choosable[][];
}

let ladderCache: Ladder | null = null;

function ladder(cards: readonly Choosable[], seed: string): Ladder {
  if (ladderCache?.cards === cards && ladderCache.seed === seed) return ladderCache;
  const keyed = cards
    .map((card) => ({ card, key: hash32(`${seed}:${card.i}`) }))
    .sort((a, b) => a.card.p - b.card.p || a.key - b.key || (a.card.i < b.card.i ? -1 : 1));
  const bands: Choosable[][] = [[], [], [], [], []];
  for (const { card } of keyed) bands[card.d ?? 0]!.push(card);
  ladderCache = { cards, seed, bands };
  return ladderCache;
}

/** Whether the catalog grades its cards, so that new cards follow the learner's level */
export function catalogGraded(cards: readonly Choosable[]): boolean {
  return cards.some((card) => card.d);
}

/** The topics the catalog has cards in */
export function catalogTopics(cards: readonly Choosable[]): Set<Topic> {
  return new Set(cards.map(topicOf));
}

/** The topic every learner keeps: the expressions any executive meets (decision 0451) */
export const ALWAYS_ON_TOPIC: Topic = 'general';

/** `topics` with `topic` turned on or off, in the catalog's order; General always stays on (decision 0451) */
export function withTopic(topics: readonly Topic[], topic: Topic, on: boolean): Topic[] {
  return TOPICS.filter((t) => t === ALWAYS_ON_TOPIC || (t === topic ? on : topics.includes(t)));
}

/**
 * The known topics a backup or an older version saved, once each and in the catalog's order, with General on;
 * every topic when it saved none
 */
export function keptTopics(saved: unknown): Topic[] {
  if (!Array.isArray(saved)) return [...TOPICS];
  return TOPICS.filter((t) => t === ALWAYS_ON_TOPIC || saved.includes(t));
}

/**
 * The first card of `cards` that `fits`, of the highest priority left; one of another category than `lastCategory`
 * when that priority has one
 */
function firstFitting(cards: readonly Choosable[], fits: (card: Choosable) => boolean, lastCategory: number) {
  let first: Choosable | undefined;
  for (const card of cards) {
    if (!fits(card)) continue;
    if (first && card.p !== first.p) break;
    if (card.c !== lastCategory) return card;
    first ??= card;
  }
  return first;
}

export interface NewCardChoice {
  /** The catalog */
  cards: readonly Choosable[];
  /** Whose order the cards come in: the account */
  seed: string;
  level: Level;
  /** The topics the learner chose; at least one */
  topics: readonly Topic[];
  states: ReadonlyMap<string, CardState>;
  count: number;
  /** Cards already in today's plan */
  skip?: ReadonlySet<string>;
  /** Only a requested extra round can run past the chosen topics (0148). */
  extra?: boolean;
}

/** The next `count` new catalog cards for this learner, never studied or hidden, fewer when the catalog runs out */
export function chooseNewCards({ cards, seed, level, topics, states, count, skip, extra }: NewCardChoice): string[] {
  const { bands } = ladder(cards, seed);
  const weights = bandWeights(level.rating);
  const placementTopics: readonly Topic[] = topics.includes('general') ? ['general'] : topics;
  const chosen: string[] = [];
  const taken = new Set<string>();
  let lastCategory = -1;
  const pick = (band: Band, allowed: readonly Topic[], finalRound = false) => {
    const fits = (card: Choosable) => {
      if (taken.has(card.i) || skip?.has(card.i) || !allowed.includes(topicOf(card))) return false;
      const state = states.get(card.i);
      return !state?.memory && !state?.hidden;
    };
    const order = bandsToTry(band, weights);
    // The voluntary round can still reach the last basic cards (0148).
    if (finalRound && weights[1] === 0) order.push(1);
    for (const b of order) {
      const card = firstFitting(bands[b]!, fits, lastCategory);
      if (card) return card;
    }
    return undefined;
  };
  for (let n = 0; n < count; n++) {
    const band = drawBand(weights, seededUnit(`${seed}:new:${level.cardsRated}:${n}`));
    const placingNow = level.cardsRated + n < LEVEL_RULES.placementCards;
    const card =
      (placingNow && pick(band, placementTopics)) || pick(band, topics) || (extra && pick(band, TOPICS, true));
    if (!card) break;
    chosen.push(card.i);
    taken.add(card.i);
    lastCategory = card.c;
  }
  return chosen;
}
