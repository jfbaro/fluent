import { describe, expect, it } from 'vitest';
import { awayTime, opposite, pose, signOf } from './card-turn.ts';
import { DUR_FAST_MS, DUR_TURN_MS } from './motion.ts';

describe('the rest of a turn after the finger lets go', () => {
  it('carries on from the angle the finger reached, on either side', () => {
    const duration = (from: number) => awayTime({ mode: 'coin', from });
    expect(duration(0)).toBe(DUR_TURN_MS / 2);
    expect(duration(45)).toBe(DUR_TURN_MS / 4);
    expect(duration(-45)).toBe(duration(45));
    expect(duration(90)).toBe(0);
    expect(duration(-105)).toBe(0);
  });

  it('keeps the slide and the fade the same length however far the finger went', () => {
    for (const mode of ['fade', 'slide'] as const) expect(awayTime({ mode, from: -120 })).toBe(DUR_FAST_MS);
  });
});

describe('the pose of a turning card', () => {
  it('turns around the upright axis sideways and the level axis up and down', () => {
    expect(pose('coin', 'right', 30, 180)).toContain('rotateY(30deg)');
    expect(pose('coin', 'up', -30, 320)).toContain('rotateX(30deg)');
  });

  it('moves back as far as its near edge comes forward, so it never grows past the card', () => {
    const depth = (way: 'right' | 'up', reach: number) =>
      Number(/translateZ\((-?[\d.]+)px\)/.exec(pose('coin', way, 90, reach))![1]);
    expect(depth('right', 180)).toBeCloseTo(-180);
    expect(depth('up', 320)).toBeCloseTo(-320);
    expect(pose('coin', 'left', 0, 180)).toContain('translateZ(0px)');
  });

  it('slides along the axis of the swipe, and a fade does not move', () => {
    expect(pose('slide', 'left', -12, 180)).toBe('translate3d(-12px, 0, 0)');
    expect(pose('slide', 'up', -12, 320)).toBe('translate3d(0, -12px, 0)');
    expect(pose('fade', 'right', 0.1, 180)).toBe('none');
  });

  it('comes back in from the opposite edge', () => {
    expect(opposite('left')).toBe('right');
    expect(opposite('up')).toBe('down');
    expect(signOf('up')).toBe(-1);
    expect(signOf('right')).toBe(1);
  });
});
