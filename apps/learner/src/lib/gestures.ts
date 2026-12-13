/**
 * What the study card's swipes do (docs/decisions/0030-two-grade-study-card.md).
 *
 * The front turns over: a tap, Show meaning, Space, or a swipe to either side. It never rates. On the back a swipe
 * rates, and the swipe layout says which side carries which rating: by default left is Missed it and right is Knew
 * it. Up and down belong to scrolling. Hide is a button on both faces, never a swipe. Keys belong to ratings and
 * never move with the layout. Everything that names or performs a swipe (the card, its buttons, the hints, Settings
 * and usage statistics) reads it from here, so no screen hard-codes a direction.
 */
import type { Outcome } from '@fluent/shared/fsrs-settings';

export type Side = 'left' | 'right';
/** Which rating each side carries on the back of the card */
export type SwipeLayout = Record<Side, Outcome>;

export const SIDES: readonly Side[] = ['left', 'right'];
export const RATINGS: readonly Outcome[] = ['missed', 'knew'];

export const DEFAULT_LAYOUT: Readonly<SwipeLayout> = { left: 'missed', right: 'knew' };

/** Keyboard shortcuts: 1 Missed it, 2 Knew it, whichever side carries them */
export const RATING_KEYS: Record<Outcome, string> = { missed: '1', knew: '2' };
export const HIDE_KEY = 'H';

/** String key of each rating's label */
export const RATING_LABELS: Record<Outcome, 'missedIt' | 'knewIt'> = { missed: 'missedIt', knew: 'knewIt' };

/** String key of each side's name */
export const SIDE_LABELS: Record<Side, 'swipeLeft' | 'swipeRight'> = { left: 'swipeLeft', right: 'swipeRight' };

/** Arrow icon of each side */
export const SIDE_ICONS: Record<Side, 'arrow-left' | 'arrow-right'> = { left: 'arrow-left', right: 'arrow-right' };

/** The side that carries `outcome` */
export function sideOf(layout: SwipeLayout, outcome: Outcome): Side {
  return SIDES.find((s) => layout[s] === outcome) ?? 'left';
}

/** A stored layout is valid when each side carries one of the two ratings and they differ */
export function isLayout(value: unknown): value is SwipeLayout {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== SIDES.length) return false;
  const used = SIDES.map((s) => v[s]);
  return used.every((r) => RATINGS.includes(r as Outcome)) && new Set(used).size === RATINGS.length;
}

/** A swipe layout read from saved preferences, and what it says about the learner's past */
export interface SavedLayout {
  layout: SwipeLayout;
  /** The saved layout was the four-way one from before 0030 (left, right, up and down) */
  fourWay: boolean;
  /** ...and its left swipe was Effortless, which is now Missed it */
  leftWasEffortless: boolean;
}

/**
 * Reads a saved swipe layout. A two-rating layout is kept. The four-way layouts saved before 0030 do not carry
 * over: their ratings no longer exist, so the learner starts from the default, and the caller can tell them.
 */
export function readSavedLayout(value: unknown): SavedLayout {
  if (isLayout(value)) return { layout: { ...value }, fourWay: false, leftWasEffortless: false };
  const old = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const fourWay = ['left', 'right', 'up', 'down'].every((d) => typeof old[d] === 'string');
  return { layout: { ...DEFAULT_LAYOUT }, fourWay, leftWasEffortless: fourWay && old.left === 'effortless' };
}

/** Gives `side` the `outcome`; the other side takes the rating it had, so both ratings keep a swipe */
export function assign(layout: SwipeLayout, side: Side, outcome: Outcome): SwipeLayout {
  const next = { ...layout };
  const holder = sideOf(layout, outcome);
  if (holder !== side) next[holder] = layout[side];
  next[side] = outcome;
  return next;
}

export function isDefault(layout: SwipeLayout): boolean {
  return SIDES.every((s) => layout[s] === DEFAULT_LAYOUT[s]);
}

/** Compact form for usage statistics: the ratings of left and right */
export function encodeLayout(layout: SwipeLayout): string {
  return SIDES.map((s) => layout[s]).join(',');
}
