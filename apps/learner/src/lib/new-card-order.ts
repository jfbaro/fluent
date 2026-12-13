/**
 * The order new catalog cards come in (docs/decisions/0070-a-round-then-the-missed-cards.md).
 *
 * Every learner gets the whole catalog, each card once, in an order of their own: shuffled with the learner's
 * account as the seed, so it is the same on every visit, release and device, and a card added to the catalog later
 * takes a random place without moving the others. Priority still leads (every priority 1 card before priority 2),
 * except that every third of a learner's first new cards is one of the hardest the catalog grades (very hard, or
 * hard when those run out), so the first sessions show real progress rather than only familiar phrases. Two cards of one category never come one after the
 * other while another category can go between, so near synonyms from one theme do not arrive together.
 */
import type { CardRecord } from '@fluent/shared/catalog';

/** A 32-bit hash of `text`: FNV-1a with MurmurHash3's final mix, so close inputs land far apart */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The first new cards, where the hardest ones get their share */
export const EARLY_CARDS = 30;
/** Of the first new cards, one in this many is one of the hardest while there are any */
export const HARD_EVERY = 3;

type Ordered = Pick<CardRecord, 'i' | 'p' | 'c' | 'd'>;

/** Moves the hardest cards forward, in their shuffled order, so that every HARD_EVERY-th of the first EARLY_CARDS is one */
function hardEarly<T extends Ordered>(cards: readonly T[]): T[] {
  const share = Math.floor(EARLY_CARDS / HARD_EVERY);
  const early = [...cards.filter((c) => c.d === 3), ...cards.filter((c) => c.d === 2)].slice(0, share);
  if (early.length === 0) return [...cards];
  const pulled = new Set(early);
  const rest = cards.filter((c) => !pulled.has(c));
  const placed: T[] = [];
  let u = 0;
  let r = 0;
  while (placed.length < cards.length) {
    const slot = placed.length < EARLY_CARDS && placed.length % HARD_EVERY === 1;
    if ((slot && u < early.length) || r >= rest.length) placed.push(early[u++]!);
    else placed.push(rest[r++]!);
  }
  return placed;
}

/**
 * Keeps `cards` in order, except that a card of the category just placed waits for the first card of another one.
 * Waiting cards go first, as soon as they may, so none drifts far from its place.
 */
function spreadCategories<T extends Ordered>(cards: readonly T[]): T[] {
  const placed: T[] = [];
  const waiting: T[] = [];
  let next = 0;
  while (placed.length < cards.length) {
    const last = placed.at(-1)?.c;
    const held = waiting.findIndex((c) => c.c !== last);
    if (held >= 0) {
      placed.push(waiting.splice(held, 1)[0]!);
    } else if (next < cards.length) {
      const card = cards[next++]!;
      if (card.c === last) waiting.push(card);
      else placed.push(card);
    } else {
      // Only cards of one category are left
      placed.push(waiting.shift()!);
    }
  }
  return placed;
}

/** The ids of `cards` in the order a learner whose account is `seed` gets them as new cards */
export function newCardOrder(cards: readonly Ordered[], seed: string): string[] {
  const shuffled = cards
    .map((card) => ({ card, key: hash32(`${seed}:${card.i}`) }))
    .sort((a, b) => a.card.p - b.card.p || a.key - b.key || (a.card.i < b.card.i ? -1 : 1))
    .map(({ card }) => card);
  return spreadCategories(hardEarly(shuffled)).map((card) => card.i);
}
