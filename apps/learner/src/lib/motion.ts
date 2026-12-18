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

/** `--dur-fast` in milliseconds: a quick change, such as the fade that stands in for a motion with Reduce Motion */
export const DUR_FAST_MS = 140;

/** `--dur-turn` in milliseconds: the study card turning all the way over, half away and half back in (decision 0127) */
export const DUR_TURN_MS = 380;

/** `--ease-in`: a turn that starts from rest and speeds up toward its edge, or a card tossed off */
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';

/** `--ease-follow`: a card that carries on at the speed the finger left it */
export const EASE_FOLLOW = 'cubic-bezier(0.33, 0.33, 0.9, 0.7)';

/** `--ease-spring`: a card let go short of acting, springing back to rest */
export const EASE_SPRING = 'cubic-bezier(0.34, 1.3, 0.64, 1)';

/** `--ease-land`: a face turning in and settling flat */
export const EASE_LAND = 'cubic-bezier(0, 0, 0.2, 1)';

/** `--card-perspective` in pixels: how far the eye is from the turning card */
export const CARD_PERSPECTIVE_PX = 1400;

/** `--dur-fly` in milliseconds: what a swipe did popping in where the card left, then flying into its count (0111) */
export const DUR_FLY_MS = 820;

/** `--dur-bump` in milliseconds: a count growing for a moment as what a swipe did lands in it (0111) */
export const DUR_BUMP_MS = 260;

/** `--dur-demo-pull` in milliseconds: the gesture demonstration's hand pulling the card toward a swipe (0264) */
export const DUR_DEMO_PULL_MS = 560;

/** `--dur-demo-hold` in milliseconds: the same hand holding still, so a step reads before the next (0264) */
export const DUR_DEMO_HOLD_MS = 480;
