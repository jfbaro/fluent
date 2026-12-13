// Animations run from script (element.animate) cannot read CSS variables, so apps/learner/src/lib/motion.ts copies
// the motion tokens it needs. This keeps each copy equal to its token in packages/shared/src/tokens.css: every
// export of motion.ts is checked against the token of the same name (DUR_TURN_MS is --dur-turn, in ms; a name ending
// in _PX is in px).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as motion from '../../apps/learner/src/lib/motion.ts';

const tokens = readFileSync(new URL('../../packages/shared/src/tokens.css', import.meta.url), 'utf8');

/** Each token's first value in tokens.css, which is its value without Reduce Motion */
const firstValues = new Map();
for (const [, name, value] of tokens.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
  if (!firstValues.has(name)) firstValues.set(name, value.trim());
}
const token = (name) => firstValues.get(name);

/** The token a constant copies: EASE_OUT is --ease-out, DUR_MS is --dur, CARD_SLIDE_PX is --card-slide */
const tokenOf = (name) =>
  '--' +
  name
    .toLowerCase()
    .replace(/_(ms|px)$/, '')
    .replaceAll('_', '-');

describe('script animations use the motion tokens', () => {
  for (const [name, value] of Object.entries(motion)) {
    it(`${name} is ${tokenOf(name)}`, () => {
      const unit = name.endsWith('_PX') ? 'px' : 'ms';
      expect(typeof value === 'number' ? `${value}${unit}` : value).toBe(token(tokenOf(name)));
    });
  }
});
