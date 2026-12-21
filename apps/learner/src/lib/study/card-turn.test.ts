import { describe, expect, it, vi } from 'vitest';
import { flightTime, opposite, pose, signOf, slid, turnMode } from './card-turn.ts';
import { DUR_FAST_MS, DUR_SLOW_MS } from '../motion.ts';

describe('the pose of a card turning between its faces (decision 0127)', () => {
  it('turns around the upright axis sideways and the level axis up and down', () => {
    expect(pose('right', 30, 180)).toContain('rotateY(30deg)');
    expect(pose('up', -30, 320)).toContain('rotateX(30deg)');
  });

  it('moves back as far as its near edge comes forward, so it never grows past the card', () => {
    const depth = (way: 'right' | 'up', reach: number) =>
      Number(/translateZ\((-?[\d.]+)px\)/.exec(pose(way, 90, reach))![1]);
    expect(depth('right', 180)).toBeCloseTo(-180);
    expect(depth('up', 320)).toBeCloseTo(-320);
    expect(pose('left', 0, 180)).toContain('translateZ(0px)');
  });

  it('is one transform, so a turn stays on the compositor', () => {
    expect(pose('right', 45, 180)).toMatch(/^perspective\(\d+px\) translateZ\(-?[\d.]+px\) rotateY\(45deg\)$/);
  });

  it('turns like a coin, and only fades with Reduce Motion', () => {
    const reduced = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));
    reduced(false);
    expect(turnMode()).toBe('coin');
    reduced(true);
    expect(turnMode()).toBe('fade');
    vi.unstubAllGlobals();
  });

  it('comes back in from the opposite edge', () => {
    expect(opposite('left')).toBe('right');
    expect(opposite('up')).toBe('down');
    expect(signOf('up')).toBe(-1);
    expect(signOf('right')).toBe(1);
  });
});

describe('a card sliding with the finger (decision 0072)', () => {
  const tilt = (pose: string) => Number(/rotate\((-?[\d.]+)deg\)/.exec(pose)![1]);

  it('keeps the tilt during a native pan without applying the horizontal distance twice', () => {
    for (const way of ['left', 'right'] as const) {
      const dx = signOf(way) * 112;
      const pan = slid(way, dx, 180, true);
      expect(pan).toContain('translate3d(0px, 0, 0)');
      expect(tilt(pan)).toBe(tilt(slid(way, dx, 180)));
    }
    expect(slid('down', 90, 210, true)).toBe(slid('down', 90, 210));
  });

  it('moves exactly as far as the finger, never turning like a coin', () => {
    for (const way of ['left', 'right', 'up', 'down'] as const) {
      const offset = signOf(way) * 120;
      const pose = slid(way, offset, 180);
      expect(pose).toContain(way === 'left' || way === 'right' ? `translate3d(${offset}px, 0, 0)` : `(0, ${offset}px`);
      expect(pose).not.toMatch(/rotate[XY]|perspective/);
    }
  });

  it('tilts a little toward the finger sideways, more the further it goes, and stays level up and down', () => {
    expect(tilt(slid('right', 90, 180))).toBeGreaterThan(0);
    expect(tilt(slid('left', -90, 180))).toBeLessThan(0);
    expect(tilt(slid('right', 180, 180))).toBeGreaterThan(tilt(slid('right', 90, 180)));
    expect(Math.abs(tilt(slid('right', 2000, 180)))).toBeLessThanOrEqual(10);
    expect(tilt(slid('up', -200, 320))).toBe(0);
    expect(tilt(slid('down', 200, 320))).toBe(0);
  });

  it('carries on off the screen at the speed the finger let go, within the usual lengths of a motion', () => {
    expect(flightTime(100, 2, 500)).toBe(200);
    expect(flightTime(-100, -2, 500)).toBe(200);
    expect(flightTime(0, 0, 450), 'a button tosses it off quickly').toBe(250);
    expect(flightTime(400, 0.2, 450), 'a slow release never crawls').toBe(DUR_FAST_MS);
    expect(flightTime(0, 0.01, 2000)).toBe(DUR_SLOW_MS);
    expect(flightTime(100, 9, 500)).toBe(DUR_FAST_MS);
  });
});
