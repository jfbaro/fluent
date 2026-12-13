// Animations run from script (element.animate) cannot read CSS variables, so apps/learner/src/lib/motion.ts copies
// the motion tokens it needs. This keeps each copy equal to its token in packages/shared/src/tokens.css.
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

describe('script animations use the motion tokens', () => {
  for (const [name, value] of Object.entries(motion)) {
    const key =
      '--' +
      name
        .toLowerCase()
        .replace(/_(ms|px)$/, '')
        .replaceAll('_', '-');
    it(`${name} is ${key}`, () => {
      const unit = name.endsWith('_PX') ? 'px' : 'ms';
      expect(typeof value === 'number' ? `${value}${unit}` : value).toBe(token(key));
    });
  }
});
