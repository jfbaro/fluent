/**
 * Which expressions Listen plays (decision 0050, as changed by 0071). Pure: reads the learner's saved ratings and
 * returns the playlist, so the same history always gives the same list. Nothing here touches storage, the network or
 * the scheduler.
 *
 * Every visible catalog card with a recent miss (difficulty.ts), hardest first, however many there are. Listen unlocks
 * once five cards qualify.
 */
import { hardest, type Difficulty, type Rating } from './difficulty.ts';

/** Expressions a learner must have missed recently before Listen opens (the owner's rule, decision 0050) */
export const UNLOCK_CARDS = 5;

/**
 * The playlist, in playing order: every card with a recent miss, the hardest first. `eligible` says whether a card
 * may play now: in the catalog and not hidden. Personal expressions never play.
 */
export function listenList(reviews: readonly Rating[], eligible: (id: string) => boolean): Difficulty[] {
  return hardest(reviews, eligible, Infinity);
}

/** Whether a list is long enough for Listen to open, and how far along it is (capped, for "2 of 5") */
export function listenUnlock(list: readonly Difficulty[]): { have: number; unlocked: boolean } {
  return { have: Math.min(list.length, UNLOCK_CARDS), unlocked: list.length >= UNLOCK_CARDS };
}
