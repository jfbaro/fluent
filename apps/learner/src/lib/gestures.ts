/**
 * Swipe layout: which study action each swipe direction performs (docs/decisions/0012-gestures.md).
 *
 * A layout is always a one-to-one assignment of the four actions to the four directions, so every
 * action stays reachable by a swipe. Assigning an action that another direction holds swaps the two.
 * Ratings need the answer face; Hide works on either face, whichever direction carries it.
 */
import type { Outcome } from '@fluent/shared/fsrs-settings';
import type { SwipeDirection } from './swipe.ts';

export type GestureAction = Outcome | 'hide';
export type GestureLayout = Record<SwipeDirection, GestureAction>;

export const DIRECTIONS: readonly SwipeDirection[] = ['left', 'right', 'up', 'down'];
export const ACTIONS: readonly GestureAction[] = ['effortless', 'recalled', 'reallyHard', 'hide'];

export const DEFAULT_LAYOUT: Readonly<GestureLayout> = {
  left: 'effortless',
  right: 'recalled',
  up: 'reallyHard',
  down: 'hide'
};

/** Keyboard shortcuts belong to actions, not directions, so they never move with the layout. */
export const ACTION_KEYS: Record<GestureAction, string> = {
  reallyHard: '1',
  recalled: '2',
  effortless: '3',
  hide: 'H'
};

/** Arrow icon of each direction */
export const DIRECTION_ICONS: Record<SwipeDirection, 'arrow-left' | 'arrow-right' | 'arrow-up' | 'arrow-down'> = {
  left: 'arrow-left',
  right: 'arrow-right',
  up: 'arrow-up',
  down: 'arrow-down'
};

/**
 * Icon beside the action label on a dragged card: a check for the two good ratings, the closed eye for
 * Hide, and for Really hard the arrow of its own direction (an up arrow in the default layout).
 */
export function dragIcon(
  direction: SwipeDirection,
  action: GestureAction
): 'check' | 'eye-off' | (typeof DIRECTION_ICONS)[SwipeDirection] {
  if (action === 'hide') return 'eye-off';
  if (action === 'reallyHard') return DIRECTION_ICONS[direction];
  return 'check';
}

/** String key of each direction's name */
export const DIRECTION_LABELS: Record<SwipeDirection, 'swipeLeft' | 'swipeRight' | 'swipeUp' | 'swipeDown'> = {
  left: 'swipeLeft',
  right: 'swipeRight',
  up: 'swipeUp',
  down: 'swipeDown'
};

/** String key of each action's label */
export const ACTION_LABELS: Record<GestureAction, 'effortless' | 'recalled' | 'reallyHard' | 'hideCard'> = {
  effortless: 'effortless',
  recalled: 'recalled',
  reallyHard: 'reallyHard',
  hide: 'hideCard'
};

export function isLayout(value: unknown): value is GestureLayout {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const used = DIRECTIONS.map((d) => v[d]);
  return used.every((a) => ACTIONS.includes(a as GestureAction)) && new Set(used).size === ACTIONS.length;
}

/** Gives `direction` the `action`; the direction that held it takes the replaced action. */
export function assign(layout: GestureLayout, direction: SwipeDirection, action: GestureAction): GestureLayout {
  const next = { ...layout };
  const holder = DIRECTIONS.find((d) => layout[d] === action);
  if (holder && holder !== direction) next[holder] = layout[direction];
  next[direction] = action;
  return next;
}

export function directionOf(layout: GestureLayout, action: GestureAction): SwipeDirection {
  return DIRECTIONS.find((d) => layout[d] === action) ?? 'down';
}

export function isDefault(layout: GestureLayout): boolean {
  return DIRECTIONS.every((d) => layout[d] === DEFAULT_LAYOUT[d]);
}

/** Compact form for usage statistics: actions of left, right, up and down */
export function encodeLayout(layout: GestureLayout): string {
  return DIRECTIONS.map((d) => layout[d]).join(',');
}

/** Set by Settings › Swipe guide before returning to study, so the study card replays the guide once. */
export const guideReplay = { pending: false };
