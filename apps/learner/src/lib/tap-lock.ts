/**
 * Taps that belong to the one before (design audit E03). Right after a tap turns the card, or Undo brings one back, a
 * second tap at the same place is the rest of a double tap and does nothing: it never rates the card it lands on. A
 * tap somewhere else, on a rating button below the text say, is a new intent and counts at once, however soon it comes.
 */

/** How far the second tap of a double tap lands from the first, at most, in CSS pixels */
const SAME_PLACE_PX = 40;

/** A pointer that went down, where and when (a `performance.now()` time) */
export type PointerAt = { x: number; y: number; time: number };

/** The place of the tap that turned the card or took an answer back, and until when a tap there is its echo */
export type TapLock = { x: number; y: number; until: number };

/** The lock an action sets until `until`, when a pointer went down for it in the last second; a key sets none */
export function lockAt(down: PointerAt, now: number, until: number): TapLock | null {
  return now - down.time <= 1000 ? { x: down.x, y: down.y, until } : null;
}

/** Whether a tap at `at` is the echo of the locked one: soon after it and at the same place */
export function isEcho(lock: TapLock | null, at: PointerAt): boolean {
  if (!lock || at.time >= lock.until) return false;
  return Math.hypot(at.x - lock.x, at.y - lock.y) <= SAME_PLACE_PX;
}
