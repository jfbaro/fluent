/**
 * What the study card's gestures do (docs/decisions/0059-card-turns-both-ways.md,
 * docs/decisions/0070-a-round-then-the-missed-cards.md, docs/decisions/0096-missed-it-rates-from-the-front.md and
 * docs/decisions/0125-the-four-swipes-are-the-learners-to-assign.md).
 *
 * A tap turns the card over, and a tap on the back turns it back. A swipe acts, on either face, a front not turned yet
 * included (decision 0096). The swipe layout says which of the four actions each of the four directions carries: by
 * default left is Missed it, right is Knew it, up is Know it by heart and down is Hide card, and the learner can
 * assign them differently, each action to exactly one direction (decision 0125). Keys belong to actions and never
 * move with the layout. Everything that names or performs a swipe (the card, its buttons, the hints, Settings and
 * usage statistics) reads it from here, so no screen hard-codes a direction.
 */
import type { Outcome } from '@fluent/shared/fsrs-settings';

/** The four ways a card can leave, as the swipe that sends it goes */
export type Exit = 'left' | 'right' | 'up' | 'down';
/** What a swipe does: one of the three ratings, or Hide card */
export type Action = Outcome | 'hide';
/** Which action each direction carries: every action sits in exactly one direction */
export type SwipeLayout = Record<Exit, Action>;

/** Every way a card leaves, in the order the card names them: left, right, up, then down */
export const EXITS: readonly Exit[] = ['left', 'right', 'up', 'down'];
/** The four actions, in the order Settings lists them */
export const ACTIONS: readonly Action[] = ['missed', 'knew', 'known', 'hide'];

export const DEFAULT_LAYOUT: Readonly<SwipeLayout> = { left: 'missed', right: 'knew', up: 'known', down: 'hide' };

/** Keyboard shortcuts: 1 Missed it, 2 Knew it, 3 Know it by heart, whichever way carries them */
export const RATING_KEYS: Record<Outcome, string> = { missed: '1', knew: '2', known: '3' };
export const HIDE_KEY = 'H';

/** String key of each rating's label */
export const RATING_LABELS = {
  missed: 'missedIt',
  knew: 'knewIt',
  known: 'knowItByHeart'
} as const satisfies Record<Outcome, string>;

/** String key of each action's label: the rating it gives, or Hide card */
export const ACTION_LABELS = { ...RATING_LABELS, hide: 'hideCard' } as const satisfies Record<Action, string>;

/** String key of each swipe's name */
export const SWIPE_LABELS = {
  left: 'swipeLeft',
  right: 'swipeRight',
  up: 'swipeUp',
  down: 'swipeDown'
} as const satisfies Record<Exit, string>;

/** String key of each direction as a hint says it ("swipe the card left"); in some languages it carries its preposition */
export const DIRECTION_WORDS = {
  left: 'sideLeft',
  right: 'sideRight',
  up: 'sideUp',
  down: 'sideDown'
} as const satisfies Record<Exit, string>;

/** Arrow icon of each swipe */
export const SWIPE_ICONS = {
  left: 'arrow-left',
  right: 'arrow-right',
  up: 'arrow-up',
  down: 'arrow-down'
} as const satisfies Record<Exit, string>;

/** What a swipe does */
export function actionOf(layout: SwipeLayout, exit: Exit): Action {
  return layout[exit];
}

/**
 * String key of what a swipe does: the rating it gives, or Hide card. The card's buttons, its drag labels and what a
 * swipe did all name a swipe this way, each with the swipe's arrow, so Hide card reads like the others (R99).
 */
export function exitLabel(layout: SwipeLayout, exit: Exit) {
  return ACTION_LABELS[layout[exit]];
}

/** The rating a swipe gives, or null when it hides the card */
export function ratingOf(layout: SwipeLayout, exit: Exit): Outcome | null {
  const action = layout[exit];
  return action === 'hide' ? null : action;
}

/** The swipe that does `action`, so its button and key send the card the same way */
export function exitOf(layout: SwipeLayout, action: Action): Exit {
  return EXITS.find((e) => layout[e] === action) ?? 'left';
}

/** A stored layout is valid when each direction carries an action and every action is carried once */
export function isLayout(value: unknown): value is SwipeLayout {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== EXITS.length) return false;
  const used = EXITS.map((e) => v[e]);
  return used.every((a) => ACTIONS.includes(a as Action)) && new Set(used).size === ACTIONS.length;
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
 * Reads a saved swipe layout. A four-action layout is kept. The two-rating layout saved between 0030 and 0125 (only
 * left and right) keeps its two sides, and up and down stay as they were: Know it by heart and Hide card. The
 * four-way layouts saved before 0030 do not carry over: their ratings no longer exist, so the learner starts from the
 * default, and the caller can tell them.
 */
export function readSavedLayout(value: unknown): SavedLayout {
  if (isLayout(value)) return { layout: { ...value }, fourWay: false, leftWasEffortless: false };
  const old = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const sides = [old.left, old.right];
  if (Object.keys(old).length === 2 && sides.includes('missed') && sides.includes('knew')) {
    const layout = { ...DEFAULT_LAYOUT, left: old.left, right: old.right } as SwipeLayout;
    return { layout, fourWay: false, leftWasEffortless: false };
  }
  // The ratings that only the four-way layouts before 0030 had
  const before0030 = ['effortless', 'recalled', 'reallyHard'];
  const fourWay =
    EXITS.every((d) => typeof old[d] === 'string') && EXITS.some((d) => before0030.includes(old[d] as string));
  return { layout: { ...DEFAULT_LAYOUT }, fourWay, leftWasEffortless: fourWay && old.left === 'effortless' };
}

/**
 * Gives `exit` the `action`; the direction that carried the action takes the one `exit` had, so every action keeps a
 * direction.
 */
export function assign(layout: SwipeLayout, exit: Exit, action: Action): SwipeLayout {
  const next = { ...layout };
  const holder = exitOf(layout, action);
  if (holder !== exit) next[holder] = layout[exit];
  next[exit] = action;
  return next;
}

export function isDefault(layout: SwipeLayout): boolean {
  return EXITS.every((e) => layout[e] === DEFAULT_LAYOUT[e]);
}

/** Compact form for usage statistics: the actions of left, right, up and down */
export function encodeLayout(layout: SwipeLayout): string {
  return EXITS.map((e) => layout[e]).join(',');
}
