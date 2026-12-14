/**
 * What the study card's gestures do (docs/decisions/0059-card-turns-both-ways.md and
 * docs/decisions/0070-a-round-then-the-missed-cards.md).
 *
 * A tap turns the card over, and a tap on the back turns it back. A swipe rates, on either face: the swipe layout
 * says which side carries which rating (by default left is Missed it and right is Knew it), and up is always Know it
 * by heart. Down hides the card, as its Hide card button does. Missed it on a front whose back was not seen yet turns
 * the card to its meaning first. Keys belong to ratings and never move with the layout. Everything that names or
 * performs a swipe (the card, its buttons, the hints, Settings and usage statistics) reads it from here, so no screen
 * hard-codes a direction.
 */
import type { Outcome } from '@fluent/shared/fsrs-settings';
import type { Face } from './study.svelte.ts';

export type Side = 'left' | 'right';
/** The swipes that rate: either side, or up */
export type Swipe = Side | 'up';
/** Where a card leaves to: the way of the swipe that rated it, or down for Hide */
export type Exit = Swipe | 'down';
/** The two ratings that live on the sides and can swap places */
export type SideRating = Exclude<Outcome, 'known'>;
/** Which rating each side carries */
export type SwipeLayout = Record<Side, SideRating>;

export const SIDES: readonly Side[] = ['left', 'right'];
export const SIDE_RATINGS: readonly SideRating[] = ['missed', 'knew'];
/** The rating of the swipe up, which never moves */
export const UP_RATING = 'known' satisfies Outcome;
/** The way Hide card sends the card, with its button, its key or a swipe; it never moves (decision 0070) */
export const HIDE_WAY = 'down' satisfies Exit;

export const DEFAULT_LAYOUT: Readonly<SwipeLayout> = { left: 'missed', right: 'knew' };

/** Keyboard shortcuts: 1 Missed it, 2 Knew it, 3 Know it by heart, whichever way carries them */
export const RATING_KEYS: Record<Outcome, string> = { missed: '1', knew: '2', known: '3' };
export const HIDE_KEY = 'H';

/** String key of each rating's label */
export const RATING_LABELS = {
  missed: 'missedIt',
  knew: 'knewIt',
  known: 'knowItByHeart'
} as const satisfies Record<Outcome, string>;

/** String key of each swipe's name */
export const SWIPE_LABELS = {
  left: 'swipeLeft',
  right: 'swipeRight',
  up: 'swipeUp',
  down: 'swipeDown'
} as const satisfies Record<Exit, string>;

/** Arrow icon of each swipe */
export const SWIPE_ICONS = {
  left: 'arrow-left',
  right: 'arrow-right',
  up: 'arrow-up',
  down: 'arrow-down'
} as const satisfies Record<Exit, string>;

/** Every way a card leaves, in the order the card names them: the two sides, up, then down for Hide card */
export const EXITS: readonly Exit[] = [...SIDES, 'up', HIDE_WAY];

/**
 * String key of what a swipe does: the rating it gives, or Hide card for down. The card's buttons, its drag labels and
 * what a swipe did all name a swipe this way, each with the swipe's arrow, so Hide card reads like the others (R99).
 */
export function exitLabel(layout: SwipeLayout, exit: Exit) {
  return exit === HIDE_WAY ? 'hideCard' : RATING_LABELS[ratingOf(layout, exit)];
}

/** The side that carries `rating` */
export function sideOf(layout: SwipeLayout, rating: SideRating): Side {
  return SIDES.find((s) => layout[s] === rating) ?? 'left';
}

/** The rating a swipe gives */
export function ratingOf(layout: SwipeLayout, swipe: Swipe): Outcome {
  return swipe === 'up' ? UP_RATING : layout[swipe];
}

/**
 * Whether giving `outcome` on `face` turns the card to its meaning instead of rating it: Missed it on a front whose
 * back was not seen since the card came up, so a missed card never leaves before its meaning was read (decision 0070)
 */
export function turnsFirst(outcome: Outcome, face: Face, checked: boolean): boolean {
  return outcome === 'missed' && face === 'question' && !checked;
}

/** The swipe that gives `outcome`, so its button and key send the card the same way */
export function swipeOf(layout: SwipeLayout, outcome: Outcome): Swipe {
  return outcome === UP_RATING ? 'up' : sideOf(layout, outcome);
}

/** A stored layout is valid when each side carries one of the two side ratings and they differ */
export function isLayout(value: unknown): value is SwipeLayout {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== SIDES.length) return false;
  const used = SIDES.map((s) => v[s]);
  return used.every((r) => SIDE_RATINGS.includes(r as SideRating)) && new Set(used).size === SIDE_RATINGS.length;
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

/** Gives `side` the `rating`; the other side takes the rating it had, so both ratings keep a swipe */
export function assign(layout: SwipeLayout, side: Side, rating: SideRating): SwipeLayout {
  const next = { ...layout };
  const holder = sideOf(layout, rating);
  if (holder !== side) next[holder] = layout[side];
  next[side] = rating;
  return next;
}

export function isDefault(layout: SwipeLayout): boolean {
  return SIDES.every((s) => layout[s] === DEFAULT_LAYOUT[s]);
}

/** Compact form for usage statistics: the ratings of left and right */
export function encodeLayout(layout: SwipeLayout): string {
  return SIDES.map((s) => layout[s]).join(',');
}
