import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, assign, directionOf, encodeLayout, isDefault, isLayout } from './gestures.ts';

describe('swipe layout', () => {
  it('swaps when an action moves to a direction that held another one', () => {
    const next = assign({ ...DEFAULT_LAYOUT }, 'up', 'hide');
    expect(next).toEqual({ left: 'effortless', right: 'recalled', up: 'hide', down: 'reallyHard' });
    expect(isLayout(next)).toBe(true);
    expect(isDefault(next)).toBe(false);
  });

  it('keeps the layout when the action is already there', () => {
    expect(assign({ ...DEFAULT_LAYOUT }, 'left', 'effortless')).toEqual(DEFAULT_LAYOUT);
  });

  it('never loses an action, whatever sequence of choices', () => {
    let layout = { ...DEFAULT_LAYOUT };
    const dirs = ['left', 'right', 'up', 'down'] as const;
    const acts = ['effortless', 'recalled', 'reallyHard', 'hide'] as const;
    for (let i = 0; i < 200; i++) {
      layout = assign(layout, dirs[(i * 7) % 4]!, acts[(i * 5 + 1) % 4]!);
      expect(isLayout(layout)).toBe(true);
    }
  });

  it('rejects stored layouts that are not one action per direction', () => {
    expect(isLayout({ left: 'hide', right: 'hide', up: 'reallyHard', down: 'recalled' })).toBe(false);
    expect(isLayout({ left: 'effortless', right: 'recalled', up: 'reallyHard' })).toBe(false);
    expect(isLayout(null)).toBe(false);
  });

  it('finds directions and encodes the layout for statistics', () => {
    expect(directionOf(DEFAULT_LAYOUT, 'hide')).toBe('down');
    expect(encodeLayout(DEFAULT_LAYOUT)).toBe('effortless,recalled,reallyHard,hide');
  });
});
