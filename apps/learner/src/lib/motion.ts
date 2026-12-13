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
