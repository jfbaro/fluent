/**
 * Which expressions Listen plays (decision 0050). Pure: reads the learner's saved ratings and returns the list, so
 * the same history always gives the same list. Nothing here touches storage, the network or the scheduler.
 *
 * For each visible catalog card, take the first rating of each of its five most recent rated days; a card with no
 * miss in that sample stays out. Hardest first by the share of missed days, then by number of misses, the latest
 * miss and the card ID; keep ten, then play them easiest first. Listen unlocks once five cards qualify.
 */
import type { ReviewRecord } from './db.ts';

/** Expressions a learner must have missed recently before Listen opens (the owner's rule, decision 0050) */
export const UNLOCK_CARDS = 5;
export const LIST_SIZE = 10;
/** Rated days sampled per card */
export const SAMPLE_DAYS = 5;

/** A rating that counts: the three grades a rating can save (1 missed, 3 and 4 recalled) */
type Rating = Pick<ReviewRecord, 'cardId' | 'grade' | 'at' | 'day'> & { id?: number };

const valid = (r: Rating) => r.grade === 1 || r.grade === 3 || r.grade === 4;

export interface Difficulty {
  cardId: string;
  /** Sampled days with a miss */
  misses: number;
  /** Sampled days */
  days: number;
  /** When the latest sampled miss happened, epoch ms */
  lastMiss: number;
}

/** The first rating of a day: the earliest, then the one saved first */
const earlier = (a: Rating, b: Rating) => a.at - b.at || (a.id ?? 0) - (b.id ?? 0);

/** How hard each card has been lately, from the first rating of each of its last five rated days */
export function difficulties(reviews: readonly Rating[], eligible: (id: string) => boolean): Difficulty[] {
  const byCard = new Map<string, Map<string, Rating>>();
  for (const r of reviews) {
    if (!valid(r) || !eligible(r.cardId)) continue;
    let days = byCard.get(r.cardId);
    if (!days) byCard.set(r.cardId, (days = new Map()));
    const first = days.get(r.day);
    if (!first || earlier(r, first) < 0) days.set(r.day, r);
  }
  const out: Difficulty[] = [];
  for (const [cardId, days] of byCard) {
    // Study days are YYYY-MM-DD keys, so text order is date order.
    const sample = [...days.entries()]
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
      .slice(0, SAMPLE_DAYS)
      .map(([, r]) => r);
    const missed = sample.filter((r) => r.grade === 1);
    out.push({
      cardId,
      misses: missed.length,
      days: sample.length,
      lastMiss: missed.reduce((latest, r) => Math.max(latest, r.at), 0)
    });
  }
  return out;
}

/** Hardest first: share of missed days (compared without division), misses, latest miss, card ID */
export function harder(a: Difficulty, b: Difficulty): number {
  return (
    b.misses * a.days - a.misses * b.days ||
    b.misses - a.misses ||
    b.lastMiss - a.lastMiss ||
    (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0)
  );
}

/**
 * The listening list, in playing order: up to ten of the hardest cards with a recent miss, the hardest last.
 * `eligible` says whether a card may play now: in the catalog and not hidden. Personal expressions never play.
 */
export function listenList(reviews: readonly Rating[], eligible: (id: string) => boolean): Difficulty[] {
  return difficulties(reviews, eligible)
    .filter((d) => d.misses > 0)
    .sort(harder)
    .slice(0, LIST_SIZE)
    .reverse();
}

/** Whether a list is long enough for Listen to open, and how far along it is (capped, for "2 of 5") */
export function listenUnlock(list: readonly Difficulty[]): { have: number; unlocked: boolean } {
  return { have: Math.min(list.length, UNLOCK_CARDS), unlocked: list.length >= UNLOCK_CARDS };
}
