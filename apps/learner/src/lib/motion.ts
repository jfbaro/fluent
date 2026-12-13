/**
 * Motion values for animations run from script (`element.animate`), which cannot read CSS variables. Each one is
 * the value of the token with the same name in `packages/shared/src/tokens.css`, and
 * `tools/quality/motion-tokens.test.mjs` keeps them equal.
 * Reduce Motion is read with `prefersReducedMotion()` from `platform.ts`.
 */

/** `--ease-out`: a quick start that settles gently, for things that arrive */
export const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** `--dur` in milliseconds: the usual length of a small change on screen */
export const DUR_MS = 220;

/** A turn speeds up from rest or follows a moving finger, then eases into the new face. */
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
export const EASE_FOLLOW = 'cubic-bezier(0.33, 0.33, 0.9, 0.7)';
export const EASE_LAND = 'cubic-bezier(0, 0, 0.2, 1)';
export const EASE_SPRING = 'cubic-bezier(0.34, 1.3, 0.64, 1)';
export const DUR_FAST_MS = 140;
export const DUR_TURN_MS = 380;

/** Geometry of a turn and its short slide alternative, in CSS pixels. */
export const CARD_PERSPECTIVE_PX = 1400;
export const CARD_DEPTH_PX = 200;
export const CARD_SLIDE_PX = 32;
