import { describe, expect, it } from 'vitest';
import { faceTurn, flightTime, signOf, slid } from './card-turn.ts';
import { DUR_FAST_MS, DUR_SLOW_MS, DUR_TURN_MS, FACE_LIFT_PX, FACE_RISE_PX } from './motion.ts';

describe('a turn between the faces (decision 0100)', () => {
  const lift = (frame: Keyframe) => Number(/translate3d\(0, (-?[\d.]+)px, 0\)/.exec(String(frame.transform))![1]);

  it('flies the face it leaves up as it fades, speeding up as it goes', () => {
    const [[from, to], timing] = faceTurn(false).away;
    expect([lift(from), from.opacity]).toEqual([0, 1]);
    expect([lift(to), to.opacity]).toEqual([-FACE_LIFT_PX, 0]);
    expect(timing.easing).toMatch(/^cubic-bezier\(0\.4, 0,/);
    expect(timing.fill, 'it stays gone until its copy is removed').toBe('forwards');
  });

  it('brings the other face up into its place after it, at rest when the turn ends', () => {
    const [[from, to], timing] = faceTurn(false).into;
    expect([lift(from), from.opacity]).toEqual([FACE_RISE_PX, 0]);
    expect([lift(to), to.opacity]).toEqual([0, 1]);
    expect(timing.delay! + Number(timing.duration)).toBe(DUR_TURN_MS);
    expect(timing.fill, 'hidden until it starts, so the two faces never rest together').toBe('backwards');
  });

  it('never turns like a coin: no rotation, no depth, and nothing moves sideways', () => {
    const { away, into } = faceTurn(false);
    const frames = JSON.stringify([away[0], into[0]]);
    expect(frames).not.toMatch(/rotate|perspective|scale/);
    expect(frames).not.toMatch(/translate3d\((?!0,)/);
  });

  it('only fades with Reduce Motion, both faces at once', () => {
    const { away, into } = faceTurn(true);
    expect(JSON.stringify([away[0], into[0]])).not.toContain('transform');
    expect([away[1].duration, into[1].duration, into[1].delay ?? 0]).toEqual([DUR_FAST_MS, DUR_FAST_MS, 0]);
  });

  it('tells each way a card leaves by its sign', () => {
    expect(signOf('up')).toBe(-1);
    expect(signOf('right')).toBe(1);
  });
});

describe('a card sliding with the finger (decision 0072)', () => {
  const tilt = (pose: string) => Number(/rotate\((-?[\d.]+)deg\)/.exec(pose)![1]);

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
