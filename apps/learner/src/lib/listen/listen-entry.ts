/**
 * Listen's entry in the rest of the app (decision 0050). Study's menu asks here whether Listen is open for this learner
 * and how close it is; that reads the reviews on the phone when the menu opens, never at launch. The ending hook lets
 * the app stop a Listen session (leaving Listen, signing out) without loading Listen's own code.
 */
import { card, catalogCards, currentRelease } from '../study/content.ts';
import type { CardState, UserDb } from '../storage/db.ts';
import type { Difficulty } from '../study/difficulty.ts';
import type { ListenSource } from './listen-pass.ts';
import { listenList, listenUnlock, ratingFacts } from './listen-selection.ts';
import { settings } from '../settings.svelte.ts';
import { inTopics } from '../study/new-card-choice.ts';
import { unlockAudio } from './wav.ts';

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

/**
 * What Listen may play as of now (decision 0099): every catalog card with a recent miss, hardest first, and the
 * catalog cards of the learner's topics. Hidden cards and cards whose latest rating is Mastered stay out.
 */
export async function readListenSource(db: UserDb, states: ReadonlyMap<string, CardState>): Promise<ListenSource> {
  const reviews = await db.allReviews();
  const eligible = listenEligible(states);
  const { missedAt, byHeart } = ratingFacts(reviews);
  const topics = settings.prefs.topics;
  const catalog = catalogCards().filter((c) => eligible(c.i) && !byHeart.has(c.i) && inTopics(c, topics));
  return { misses: listenList(reviews, eligible, (id) => card(id)?.d ?? 0), missedAt, byHeart, catalog };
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

/**
 * Listen's one audio element, kept for the app's life. Here, so a tap on the Listen tab can ask the phone for sound
 * before Listen's own code is there (decision 0533).
 */
let audio: HTMLAudioElement | undefined;
export const listenAudio = (): HTMLAudioElement => (audio ??= new Audio());

let session: { stop: () => void; play?: () => void } | null = null;
/** The last tap on the Listen tab asked for sound, and Listen has not opened yet */
let asked = false;

/** Called by Listen's player when a pass is on the screen: how to stop it, and how to play it if nothing has yet */
export function whenListenEnds(stop: () => void, play?: () => void): void {
  session = { stop, play };
}

/** Stops any Listen session at once: its sound, downloads and lock screen controls */
export function endListen(): void {
  const { stop } = session ?? {};
  session = null;
  stop?.();
}

/**
 * Call inside a tap on a tab. With "Play when Listen opens" on, the tap that opens Listen also asks for its sound; no
 * other way of arriving there does (decision 0533). `here`: Listen is on the screen already.
 */
export function tabTapped(listen: boolean, here = false): void {
  asked = listen && !here && settings.prefs.listenAutoPlay;
  if (asked) unlockAudio(listenAudio());
  else if (listen && settings.prefs.listenAutoPlay) session?.play?.();
}

/** Whether the tap that opened Listen asked for sound. Answers once, to the screen it opened. */
export function soundAsked(): boolean {
  const was = asked;
  asked = false;
  return was;
}
