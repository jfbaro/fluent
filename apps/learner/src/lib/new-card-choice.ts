/**
 * Which catalog cards a learner gets as new cards (docs/decisions/0082-new-cards-at-the-learners-level.md).
 *
 * Each new card first draws a difficulty band from a bell centred on the learner's level (lib/level.ts), so most new
 * cards sit at the level and some just above or below it, with a small floor of basic ones as a quiet check for gaps.
 * Then it takes the next card of that band in the learner's own order: priority 1 before priority 2, shuffled with
 * the account as the seed (decision 0070), and not of the category just shown while another one can come. A band
 * with nothing left gives way to the nearest band that has cards. While the first answers still place the learner,
 * cards come from the general topic only, so specialized jargon does not skew the placement.
 *
 * The draws use seeded numbers keyed by the account and the number of first answers, so a plan made again with the
 * same level gives the same cards, and an answer that moves the level changes the cards still to come.
 */
import { TOPICS, topicOf, type CardRecord, type Topic } from '@fluent/shared/catalog';
import type { CardState } from './db.ts';
import { BANDS, LEVEL_RULES, type Band, type Level } from './level.ts';
import { hash32, seededUnit } from './seeded.ts';

/** The numbers of decision 0082 for choosing bands */
export const NEW_CARD_RULES = {
  /** The width of the bell, in rating points */
  spread: 180,
  /** The smallest share of basic cards */
  basicFloor: 0.03
} as const;

export type Choosable = Pick<CardRecord, 'i' | 'p' | 'c' | 'd' | 'k'>;

/**
 * The chance of each band for a learner at `rating`: `exp(-0.5 * ((anchor - rating) / spread) ** 2)`, made to add up
 * to 1, with basic raised to its floor and the other bands scaled down to make room.
 */
export function bandWeights(rating: number): Record<Band, number> {
  const raw = BANDS.map((b) => Math.exp(-0.5 * ((LEVEL_RULES.anchors[b] - rating) / NEW_CARD_RULES.spread) ** 2));
  const total = raw.reduce((sum, w) => sum + w, 0);
  const shares = raw.map((w) => w / total);
  const floor = NEW_CARD_RULES.basicFloor;
  if (shares[0]! < floor) {
    const scale = (1 - floor) / (1 - shares[0]!);
    for (let i = 1; i < shares.length; i++) shares[i]! *= scale;
    shares[0] = floor;
  }
  return { 1: shares[0]!, 2: shares[1]!, 3: shares[2]!, 4: shares[3]! };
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
 * same distance first), and last the cards the catalog does not grade (0)
 */
export function bandsToTry(band: Band, weights: Record<Band, number>): (Band | 0)[] {
  const others = BANDS.filter((b) => b !== band).sort(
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

/** `topics` with `topic` turned on or off, in the catalog's order; the last topic left on stays on */
export function withTopic(topics: readonly Topic[], topic: Topic, on: boolean): Topic[] {
  const chosen = TOPICS.filter((t) => (t === topic ? on : topics.includes(t)));
  return chosen.length ? chosen : [...topics];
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
  const pick = (band: Band, allowed: readonly Topic[]) => {
    const fits = (card: Choosable) => {
      if (taken.has(card.i) || skip?.has(card.i) || !allowed.includes(topicOf(card))) return false;
      const state = states.get(card.i);
      return !state?.memory && !state?.hidden;
    };
    for (const b of bandsToTry(band, weights)) {
      const card = firstFitting(bands[b]!, fits, lastCategory);
      if (card) return card;
    }
    return undefined;
  };
  for (let n = 0; n < count; n++) {
    const band = drawBand(weights, seededUnit(`${seed}:new:${level.cardsRated}:${n}`));
    const placingNow = level.cardsRated + n < LEVEL_RULES.placementCards;
    const card = (placingNow && pick(band, placementTopics)) || pick(band, topics) || (extra && pick(band, TOPICS));
    if (!card) break;
    chosen.push(card.i);
    taken.add(card.i);
    lastCategory = card.c;
  }
  return chosen;
}
