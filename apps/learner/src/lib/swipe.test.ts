import { describe, expect, it } from 'vitest';
import { axisOf, COMMIT_SHARE, releaseActs, releaseVelocity, RELEASE_IDLE_MS, turnAngle, wayOf } from './swipe.ts';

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

describe('release', () => {
  /** A 390 pt phone; the card is a little narrower */
  const width = 358;

  it('acts past 28% of the width, however slow', () => {
    expect(releaseActs(-(width * COMMIT_SHARE + 1), 0, width)).toBe(true);
    expect(releaseActs(width * COMMIT_SHARE + 1, 0.01, width)).toBe(true);
  });

  it('returns to rest short of the threshold when slow', () => {
    expect(releaseActs(-60, -0.1, width)).toBe(false);
    expect(releaseActs(0, 0, width)).toBe(false);
  });

  it('acts on a quick flick once it has moved 44 px', () => {
    expect(releaseActs(-69, -0.9, width)).toBe(true);
    expect(releaseActs(-30, -0.9, width)).toBe(false);
  });

  it('returns a short flick that was held still before lifting, as in R10', () => {
    // A 69 px flick, then 700 ms still: no speed is left, and 69 px is short of the threshold
    const v = releaseVelocity(flick, { x: 131, y: 300, t: 60 + 700 }, 'x');
    expect(releaseActs(-69, v, width)).toBe(false);
  });

  it('returns a drag that turned back toward the start', () => {
    expect(releaseActs(-(width * 0.4), 0.6, width)).toBe(false);
  });
});

describe('front turn under the finger', () => {
  const width = 358;

  it('turns toward the finger: right is positive, left negative', () => {
    expect(turnAngle(40, width)).toBeGreaterThan(0);
    expect(turnAngle(-40, width)).toBeLessThan(0);
    expect(turnAngle(0, width)).toBe(0);
  });

  it('turns about 40 degrees at the threshold and never reaches edge-on under the finger', () => {
    const atThreshold = turnAngle(width * COMMIT_SHARE, width);
    expect(atThreshold).toBeGreaterThan(35);
    expect(atThreshold).toBeLessThan(50);
    expect(turnAngle(width * 3, width)).toBeLessThan(70);
  });
});

describe('where a drag heads', () => {
  it('rates toward a side sideways, Know it by heart up, and nothing down', () => {
    expect(wayOf('x', -40)).toBe('left');
    expect(wayOf('x', 40)).toBe('right');
    expect(wayOf('y', -40)).toBe('up');
    expect(wayOf('y', 40)).toBe('down');
  });
});
