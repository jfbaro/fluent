/**
 * Which expressions Listen plays (decision 0050, as changed by 0071 and 0099). Pure: reads the learner's saved ratings
 * and the catalog, and returns lists, so the same history and seed always give the same playlist. Nothing here touches
 * storage, the network or the scheduler.
 *
 * A pass plays the missed expressions first: every visible catalog card with a recent miss (difficulty.ts), hardest
 * first, however many there are. Then the whole catalog follows in an order drawn for the pass: very difficult and
 * difficult cards first, with medium and basic ones coming in after the first 30% (catalogOrder). Listen unlocks once
 * five cards have a recent miss.
 */
import { hardest, harder, type Difficulty, type Rating } from '../study/difficulty.ts';
import { hash32 } from '../seeded.ts';

/** Expressions a learner must have missed recently before Listen opens (the owner's rule, decision 0050) */
export const UNLOCK_CARDS = 5;

/** Share of the catalog part of a pass that holds only very difficult and difficult cards (decision 0099) */
export const HARD_ONLY = 0.3;

/**
 * The missed expressions, in playing order: every card with a recent miss, the hardest first. `eligible` says whether
 * a card may play now: in the catalog and not hidden. Personal expressions never play. Cards with the same record of
 * misses (a new card missed once is 1 of 1 for all of them) come in the order of the catalog's own difficulty, very
 * difficult first, then the latest miss (decision 0410); `band` gives that difficulty, 0 when the catalog gives none.
 */
export function listenList(
  reviews: readonly Rating[],
  eligible: (id: string) => boolean,
  band: (id: string) => number = () => 0
): Difficulty[] {
  const sameRecord = (a: Difficulty, b: Difficulty) => a.misses === b.misses && a.days === b.days;
  return hardest(reviews, eligible, Infinity).sort((a, b) =>
    sameRecord(a, b) ? band(b.cardId) - band(a.cardId) || harder(a, b) : harder(a, b)
  );
}

/** Whether a list is long enough for Listen to open, and how far along it is (capped, for "2 of 5") */
export function listenUnlock(list: readonly Difficulty[]): { have: number; unlocked: boolean } {
  return { have: Math.min(list.length, UNLOCK_CARDS), unlocked: list.length >= UNLOCK_CARDS };
}

export interface RatingFacts {
  /** When each card was last rated Missed it, at any rating of any day, epoch ms */
  missedAt: Map<string, number>;
  /** Cards whose latest rating is Mastered: Listen leaves them out until a later rating says otherwise */
  byHeart: Set<string>;
}

/** The latest miss of each card, and the cards whose latest rating is Mastered */
export function ratingFacts(reviews: readonly Rating[]): RatingFacts {
  const latest = new Map<string, Rating>();
  const missedAt = new Map<string, number>();
  for (const r of reviews) {
    if (r.grade !== 1 && r.grade !== 3 && r.grade !== 4) continue;
    const last = latest.get(r.cardId);
    if (!last || r.at > last.at || (r.at === last.at && (r.id ?? 0) > (last.id ?? 0))) latest.set(r.cardId, r);
    if (r.grade === 1) missedAt.set(r.cardId, Math.max(missedAt.get(r.cardId) ?? 0, r.at));
  }
  const byHeart = new Set<string>();
  for (const [id, r] of latest) if (r.grade === 4) byHeart.add(id);
  return { missedAt, byHeart };
}

/** A catalog card as the catalog order needs it: its ID and, when the catalog gives one, its difficulty */
export interface CatalogEntry {
  i: string;
  d?: 1 | 2 | 3 | 4;
}

/** `ids` in an order that `seed` fixes: the same seed always gives the same order, another seed another one */
export function seededShuffle(ids: readonly string[], seed: number): string[] {
  return ids
    .map((id) => [hash32(`${seed}:${id}`), id] as const)
    .sort(([a, x], [b, y]) => a - b || (x < y ? -1 : x > y ? 1 : 0))
    .map(([, id]) => id);
}

/**
 * The catalog part of a pass, in playing order (decision 0099). Very difficult and difficult cards come in an order
 * the pass's seed fixes; the first 30% of the part holds only them. From there medium, basic and ungraded cards come
 * in, each in its own seeded order, their share of the part growing steadily from none to all by the end: the number
 * of easier cards played by a point x of the part (0 to 1) is their total times ((x - 0.3) / 0.7)².
 */
export function catalogOrder(cards: readonly CatalogEntry[], seed: number): string[] {
  const hard = seededShuffle(
    cards.filter((c) => (c.d ?? 0) >= 3).map((c) => c.i),
    seed
  );
  const easy = seededShuffle(
    cards.filter((c) => (c.d ?? 0) < 3).map((c) => c.i),
    seed
  );
  const n = hard.length + easy.length;
  const out: string[] = [];
  let h = 0;
  let e = 0;
  for (let k = 0; k < n; k++) {
    const ramp = Math.max(0, ((k + 1) / n - HARD_ONLY) / (1 - HARD_ONLY));
    const due = Math.round(easy.length * ramp * ramp);
    out.push(e < easy.length && (e < due || h >= hard.length) ? easy[e++]! : hard[h++]!);
  }
  return out;
}
