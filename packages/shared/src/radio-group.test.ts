import { describe, expect, it } from 'vitest';
import { nextOption } from './radio-group.ts';

describe('nextOption', () => {
  it('moves one option along with the arrow keys, wrapping round at either end', () => {
    expect(nextOption('ArrowRight', 0, 3)).toBe(1);
    expect(nextOption('ArrowDown', 2, 3)).toBe(0);
    expect(nextOption('ArrowLeft', 0, 3)).toBe(2);
    expect(nextOption('ArrowUp', 1, 3)).toBe(0);
  });
  it('goes to the first and the last with Home and End', () => {
    expect(nextOption('Home', 2, 4)).toBe(0);
    expect(nextOption('End', 0, 4)).toBe(3);
  });
  it('leaves every other key, and an empty group, alone', () => {
    expect(nextOption('Tab', 0, 3)).toBeNull();
    expect(nextOption(' ', 0, 3)).toBeNull();
    expect(nextOption('ArrowRight', 0, 0)).toBeNull();
  });
});
