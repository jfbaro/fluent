import { describe, expect, it } from 'vitest';
import { demoDue, demoSteps, handFade, pullFor, swipeMotion, tapMotion } from './gesture-demo.ts';
import { DEFAULT_LAYOUT, assign } from './gestures.ts';
import { COMMIT_SHARE } from './swipe.ts';

const WIDTH = 374;

describe('the gesture demonstration', () => {
  it('shows Knew it, Missed it, Mastered and Hide card in the default layout on the front, then turns the card and back', () => {
    expect(demoSteps({ ...DEFAULT_LAYOUT }, true)).toEqual([
      { kind: 'swipe', way: 'right' },
      { kind: 'swipe', way: 'left' },
      { kind: 'swipe', way: 'up' },
      { kind: 'swipe', way: 'down' },
      { kind: 'turn' },
      { kind: 'turn' }
    ]);
  });

  it('follows the learner’s own layout, action by action', () => {
    const layout = assign(assign({ ...DEFAULT_LAYOUT }, 'up', 'knew'), 'left', 'hide');
    const ways = demoSteps(layout, true).flatMap((s) => (s.kind === 'swipe' ? [s.way] : []));
    // Knew it went up and Mastered right; Hide card went left and Missed it down
    expect(ways).toEqual(['up', 'down', 'right', 'left']);
  });

  it('shows only the sideways swipes while the text scrolls, since up and down scroll it then', () => {
    const ways = demoSteps({ ...DEFAULT_LAYOUT }, false).flatMap((s) => (s.kind === 'swipe' ? [s.way] : []));
    expect(ways).toEqual(['right', 'left']);
  });

  it('plays only on a phone that has never shown it and where nothing has been studied', () => {
    expect(demoDue(false, 0)).toBe(true);
    expect(demoDue(true, 0)).toBe(false);
    expect(demoDue(false, 12), 'a learner who studied before it existed').toBe(false);
  });

  it('pulls the card close to the distance that acts, never past it, and the hand with it', () => {
    const right = pullFor('right', WIDTH, 64);
    const commit = COMMIT_SHARE * WIDTH;
    expect(right.hand[0]).toBeGreaterThan(0.8 * commit);
    expect(right.hand[0]).toBeLessThan(commit);
    expect(right.card).toMatch(/^translate3d\(\S+px, 0, 0\) rotate\(/);
    expect(pullFor('left', WIDTH, 64).hand[0]).toBe(-right.hand[0]);
    const up = pullFor('up', WIDTH, 64);
    expect(up.hand[0]).toBe(0);
    expect(up.hand[1], 'going up it slows toward the top of the screen').toBeGreaterThan(-64);
    expect(pullFor('down', WIDTH, 64).hand[1]).toBe(right.hand[0]);
  });

  it('moves the hand, the card and the label together, and leaves the card at rest', () => {
    const motion = swipeMotion(pullFor('right', WIDTH, 64), false);
    const offsets = (frames: Keyframe[]) => frames.map((f) => f.offset);
    expect(motion.card).not.toBeNull();
    for (const frames of [motion.hand, motion.press, motion.ring, motion.card!, motion.label]) {
      expect(frames[0]!.offset).toBe(0);
      expect(frames.at(-1)!.offset).toBe(1);
      expect([...offsets(frames)].sort()).toEqual(offsets(frames));
    }
    expect(motion.card![0]!.transform).toBe(motion.card!.at(-1)!.transform);
    expect(motion.label.at(-1)!.opacity).toBe(0);
    expect(Math.max(...motion.label.map((f) => Number(f.opacity)))).toBe(1);
  });

  it('with Reduce Motion moves nothing: the touch shows and the name fades in and out where it is', () => {
    const still = swipeMotion(pullFor('up', WIDTH, 64), true);
    expect(still.card).toBeNull();
    expect(new Set(still.hand.map((f) => f.transform))).toEqual(new Set(['translate3d(0px, 0px, 0)']));
    expect(new Set(still.press.map((f) => f.transform))).toEqual(new Set(['scale(1)']));
    expect(new Set(still.ring.map((f) => f.transform))).toEqual(new Set(['scale(1)']));
    const { down, up } = tapMotion(true);
    for (const frames of [down.press, down.ring, up.press, up.ring])
      expect(frames.every((f) => f.transform === 'scale(1)')).toBe(true);
    expect(new Set(handFade('in', true).keyframes.map((f) => f.transform))).toEqual(
      new Set(['translate3d(0px, 0px, 0)'])
    );
  });
});
