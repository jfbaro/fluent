/**
 * Listen's entry in the rest of the app (decision 0050). Study's menu asks here whether Listen is open for this learner
 * and how close it is; that reads the reviews on the phone when the menu opens, never at launch. The ending hook lets
 * the app stop a Listen session (leaving Listen, signing out) without loading Listen's own code.
 */
import { card, currentRelease } from './content.ts';
import type { CardState, ReviewRecord, UserDb } from './db.ts';
import type { Difficulty } from './difficulty.ts';
import { listenList, listenUnlock } from './listen-selection.ts';
import { settings } from './settings.svelte.ts';

/** Listen is offered once its recordings are published in the release this page runs */
export function listenPublished(): boolean {
  return !!currentRelease()?.manifest.content.listen;
}

/** Cards Listen may play: catalog cards in this release (they have recordings), not personal, not hidden */
export function listenEligible(states: ReadonlyMap<string, CardState>): (id: string) => boolean {
  return (id) => {
    const c = card(id);
    return !!c && !c.personal && !states.get(id)?.hidden;
  };
}

/** The learner's playlist as of now: every catalog card with a recent miss, hardest first (decision 0071) */
export async function readListenList(db: UserDb, states: ReadonlyMap<string, CardState>): Promise<Difficulty[]> {
  return listenList(await db.all<ReviewRecord>('reviews'), listenEligible(states));
}

export interface ListenAccess {
  open: boolean;
  /** Expressions toward the five that open Listen, capped at five */
  have: number;
}

/** Open from five recently missed expressions on; once a session has played, it stays open */
export function listenAccess(list: readonly Difficulty[]): ListenAccess {
  const { have, unlocked } = listenUnlock(list);
  return { open: unlocked || settings.prefs.listenStarted, have };
}

let ending: (() => void) | null = null;

/** Called by Listen's player when a session starts: how to stop it */
export function whenListenEnds(stop: () => void): void {
  ending = stop;
}

/** Stops any Listen session at once: its sound, downloads and lock screen controls */
export function endListen(): void {
  const stop = ending;
  ending = null;
  stop?.();
}
