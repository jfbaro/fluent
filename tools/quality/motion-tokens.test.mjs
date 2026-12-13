// Animations run from script (element.animate) cannot read CSS variables, so apps/learner/src/lib/motion.ts copies
// the motion tokens it needs. This keeps each copy equal to its token in packages/shared/src/tokens.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DUR_MS, DUR_SLOW_MS, EASE_OUT } from '../../apps/learner/src/lib/motion.ts';

const tokens = readFileSync(new URL('../../packages/shared/src/tokens.css', import.meta.url), 'utf8');

/** Each token's first value in tokens.css, which is its value without Reduce Motion */
const firstValues = new Map();
for (const [, name, value] of tokens.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
  if (!firstValues.has(name)) firstValues.set(name, value.trim());
}
const token = (name) => firstValues.get(name);

describe('script animations use the motion tokens', () => {
  it('EASE_OUT is --ease-out', () => {
    expect(EASE_OUT).toBe(token('--ease-out'));
  });
  it('DUR_MS is --dur', () => {
    expect(`${DUR_MS}ms`).toBe(token('--dur'));
  });
  it('DUR_SLOW_MS is --dur-slow', () => {
    expect(`${DUR_SLOW_MS}ms`).toBe(token('--dur-slow'));
  });
});
