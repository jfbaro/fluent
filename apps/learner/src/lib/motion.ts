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

/** `--dur-slow` in milliseconds: something large moving in or out, such as a sheet */
export const DUR_SLOW_MS = 320;

/** `--dur-fast` in milliseconds: a quick change, such as the slide or fade that stands in for a turn */
export const DUR_FAST_MS = 140;

/** `--dur-turn` in milliseconds: the study card turning all the way over, half away and half back in */
export const DUR_TURN_MS = 380;

/** `--ease-in`: a turn that starts from rest and speeds up toward its edge */
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';

/** `--ease-follow`: a turn that carries on at the speed the finger left it */
export const EASE_FOLLOW = 'cubic-bezier(0.33, 0.33, 0.9, 0.7)';

/** `--ease-land`: a face turning in and settling flat */
export const EASE_LAND = 'cubic-bezier(0, 0, 0.2, 1)';

/** `--ease-spring`: a card let go short of acting, springing back to rest */
export const EASE_SPRING = 'cubic-bezier(0.34, 1.3, 0.64, 1)';

/** `--card-perspective` in pixels: how far the eye is from the turning card */
export const CARD_PERSPECTIVE_PX = 1400;

/** `--card-slide` in pixels: how far a card moves when Coin animations is off */
export const CARD_SLIDE_PX = 32;
