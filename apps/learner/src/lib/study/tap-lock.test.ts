import { describe, expect, it } from 'vitest';
import { isEcho, lockAt } from './tap-lock.ts';

describe('taps right after a turn or an Undo', () => {
  const lock = lockAt({ x: 160, y: 200, time: 1000 }, 1010, 1390);

  it('ignores the second tap of a double tap, at the same place and soon after', () => {
    expect(isEcho(lock, { x: 170, y: 210, time: 1150 })).toBe(true);
  });

  it('takes a tap on another place at once, however soon', () => {
    expect(isEcho(lock, { x: 160, y: 520, time: 1150 })).toBe(false);
  });

  it('takes a tap at the same place once the turn is over', () => {
    expect(isEcho(lock, { x: 160, y: 200, time: 1390 })).toBe(false);
  });

  it('sets no lock for an action from the keyboard, long after the last pointer', () => {
    expect(lockAt({ x: 160, y: 200, time: 1000 }, 5000, 5380)).toBeNull();
    expect(isEcho(null, { x: 160, y: 200, time: 5100 })).toBe(false);
  });
});
