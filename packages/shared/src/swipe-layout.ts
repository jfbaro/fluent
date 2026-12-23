/**
 * The swipe layout (decision 0130): which of the four actions each of the study card's four swipes carries. Shared, as
 * the layout follows the learner's account (decision 0551) and the Worker checks it. What the swipes do on the card is
 * in the learner's lib/study/gestures.ts.
 */
import type { Outcome } from './fsrs-settings.ts';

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

/** A stored layout is valid when each direction carries an action and every action is carried once */
export function isLayout(value: unknown): value is SwipeLayout {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== EXITS.length) return false;
  const used = EXITS.map((e) => v[e]);
  return used.every((a) => ACTIONS.includes(a as Action)) && new Set(used).size === ACTIONS.length;
}
