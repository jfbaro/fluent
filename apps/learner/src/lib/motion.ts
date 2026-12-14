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

/**
 * `--dur-turn` in milliseconds: the study card turning to its other face, from the first move of the face it leaves
 * to the moment the other face is at rest (decision 0100)
 */
export const DUR_TURN_MS = 380;

/** `--dur-face-in` in milliseconds: the other face rising in, at the end of a turn, once the face left is nearly gone */
export const DUR_FACE_IN_MS = 180;

/** `--ease-in`: a motion that starts from rest and speeds up as it goes, like a face flying up or a card tossed off */
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';

/** `--ease-follow`: a card that carries on at the speed the finger left it */
export const EASE_FOLLOW = 'cubic-bezier(0.33, 0.33, 0.9, 0.7)';

/** `--ease-spring`: a card let go short of acting, springing back to rest */
export const EASE_SPRING = 'cubic-bezier(0.34, 1.3, 0.64, 1)';

/** `--face-lift` in pixels: how far up the face being left flies as it fades, when the card turns */
export const FACE_LIFT_PX = 96;

/** `--face-rise` in pixels: how far below its place the other face starts as it rises in */
export const FACE_RISE_PX = 24;

/** `--dur-fly` in milliseconds: what a swipe did popping in where the card left, then flying into its count (0111) */
export const DUR_FLY_MS = 820;

/** `--dur-bump` in milliseconds: a count growing for a moment as what a swipe did lands in it (0111) */
export const DUR_BUMP_MS = 260;
