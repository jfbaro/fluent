import { describe, expect, it } from 'vitest';
import { axisOf, releaseVelocity, RELEASE_IDLE_MS } from './swipe.ts';

/** A finger moving 69 px left in six quick steps, from t=0 to t=60 */
const flick = Array.from({ length: 7 }, (_, i) => ({ x: 200 - i * 11.5, y: 300, t: i * 10 }));

describe('release speed', () => {
  it('keeps the speed of a flick released at once', () => {
    const v = releaseVelocity(flick, { x: 131, y: 300, t: 66 }, 'x');
    expect(v).toBeLessThan(-0.55);
  });

  it('has no speed left when the finger paused before lifting', () => {
    expect(releaseVelocity(flick, { x: 131, y: 300, t: 60 + 700 }, 'x')).toBe(0);
    expect(releaseVelocity(flick, { x: 131, y: 300, t: 60 + RELEASE_IDLE_MS + 1 }, 'x')).toBe(0);
  });

  it('counts where the finger lifted, so a last-moment reversal slows the release', () => {
    const v = releaseVelocity(flick, { x: 185, y: 300, t: 70 }, 'x');
    expect(Math.abs(v)).toBeLessThan(0.55);
  });
});

describe('axis lock', () => {
  it('waits on a near-diagonal drag instead of choosing vertical', () => {
    expect(axisOf(12, 12)).toBeNull();
    expect(axisOf(14, -13)).toBeNull();
  });

  it('locks to an axis that clearly leads', () => {
    expect(axisOf(20, 5)).toBe('x');
    expect(axisOf(-3, -18)).toBe('y');
  });

  it('settles a long diagonal on the larger axis', () => {
    expect(axisOf(25, 24)).toBe('x');
    expect(axisOf(-24, -25)).toBe('y');
  });

  it('ignores a drag shorter than the slop', () => {
    expect(axisOf(5, 3)).toBeNull();
  });
});
