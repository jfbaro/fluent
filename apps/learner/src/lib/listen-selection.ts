/**
 * Which expressions Listen plays (decision 0050). Pure: reads the learner's saved ratings and returns the list, so
 * the same history always gives the same list. Nothing here touches storage, the network or the scheduler.
 *
 * The hardest visible catalog cards with a recent miss (difficulty.ts); keep ten, then play them easiest first.
 * Listen unlocks once five cards qualify.
 */
import { hardest, type Difficulty, type Rating } from './difficulty.ts';

/** Expressions a learner must have missed recently before Listen opens (the owner's rule, decision 0050) */
export const UNLOCK_CARDS = 5;
const LIST_SIZE = 10;

/**
 * The listening list, in playing order: up to ten of the hardest cards with a recent miss, the hardest last.
 * `eligible` says whether a card may play now: in the catalog and not hidden. Personal expressions never play.
 */
export function listenList(reviews: readonly Rating[], eligible: (id: string) => boolean): Difficulty[] {
  return hardest(reviews, eligible, LIST_SIZE).reverse();
}

/** Whether a list is long enough for Listen to open, and how far along it is (capped, for "2 of 5") */
export function listenUnlock(list: readonly Difficulty[]): { have: number; unlocked: boolean } {
  return { have: Math.min(list.length, UNLOCK_CARDS), unlocked: list.length >= UNLOCK_CARDS };
}
