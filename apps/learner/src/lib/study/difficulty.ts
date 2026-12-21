/**
 * How hard each card has been for this learner lately. Pure: reads the saved ratings and nothing else, so the same
 * history always gives the same answer. Listen plays the hardest (decision 0050) and Progress shows them
 * (decision 0065).
 *
 * For each eligible card, take the first rating of each of its five most recent rated days. Hardest first by the
 * share of missed days, then by number of misses, the latest miss and the card ID.
 */
import type { ReviewRecord } from '../storage/db.ts';

import { SAMPLE_DAYS } from '@fluent/shared/study-limits';

/** A rating that counts: the three grades a rating can save (1 missed, 3 and 4 recalled) */
export type Rating = Pick<ReviewRecord, 'cardId' | 'grade' | 'at' | 'day'> & { id?: number };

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
    if (!valid(r)) continue;
    let days = byCard.get(r.cardId);
    if (!days) {
      if (!eligible(r.cardId)) continue;
      days = new Map();
      byCard.set(r.cardId, days);
    }
    const first = days.get(r.day);
    if (!first || earlier(r, first) < 0) days.set(r.day, r);
  }
  const out: Difficulty[] = [];
  for (const [cardId, days] of byCard) {
    // Study days are YYYY-MM-DD keys, so text order is date order.
    const sample = [...days.values()]
      .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
      .slice(0, SAMPLE_DAYS);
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

/** Up to `count` cards with a recent miss, hardest first. `eligible` says whether a card may be shown now. */
export function hardest(reviews: readonly Rating[], eligible: (id: string) => boolean, count: number): Difficulty[] {
  return difficulties(reviews, eligible)
    .filter((d) => d.misses > 0)
    .sort(harder)
    .slice(0, count);
}
