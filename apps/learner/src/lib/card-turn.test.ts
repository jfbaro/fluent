import { describe, expect, it } from 'vitest';
import { awayTime } from './card-turn.ts';
import { DUR_FAST_MS, DUR_TURN_MS } from './motion.ts';

describe('the remaining part of a turn', () => {
  it('continues from the angle the finger reached on either side', () => {
    const duration = (from: number) => awayTime({ mode: 'coin', side: from < 0 ? 'left' : 'right', from });
    expect(duration(0)).toBe(DUR_TURN_MS / 2);
    expect(duration(45)).toBe(DUR_TURN_MS / 4);
    expect(duration(-45)).toBe(duration(45));
    expect(duration(90)).toBe(0);
    expect(duration(-105)).toBe(0);
  });
  it('keeps a short fade or slide the same length however far the finger went', () => {
    for (const mode of ['fade', 'slide'] as const) {
      expect(awayTime({ mode, side: 'left', from: -120 })).toBe(DUR_FAST_MS);
    }
  });
});
