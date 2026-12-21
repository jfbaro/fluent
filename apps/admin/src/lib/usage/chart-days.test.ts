import { describe, expect, it } from 'vitest';
import { dayAt, stepDay } from './chart-days.ts';

describe('dayAt', () => {
  it('finds the column under a point, edges included', () => {
    expect(dayAt(0, 300, 30)).toBe(0);
    expect(dayAt(9.9, 300, 30)).toBe(0);
    expect(dayAt(10, 300, 30)).toBe(1);
    expect(dayAt(299, 300, 30)).toBe(29);
  });

  it('keeps a finger that slides past either edge on the nearest day', () => {
    expect(dayAt(-40, 300, 30)).toBe(0);
    expect(dayAt(340, 300, 30)).toBe(29);
  });

  it('finds nothing on an empty chart', () => {
    expect(dayAt(10, 300, 0)).toBe(-1);
    expect(dayAt(10, 0, 30)).toBe(-1);
  });
});

describe('stepDay', () => {
  it('moves one day with the arrows and a week with Page Up and Page Down, stopping at the ends', () => {
    expect(stepDay('ArrowLeft', 5, 30)).toBe(4);
    expect(stepDay('ArrowRight', 5, 30)).toBe(6);
    expect(stepDay('ArrowLeft', 0, 30)).toBe(0);
    expect(stepDay('ArrowRight', 29, 30)).toBe(29);
    expect(stepDay('PageDown', 3, 30)).toBe(0);
    expect(stepDay('PageUp', 25, 30)).toBe(29);
  });

  it('jumps to the first and last day with Home and End', () => {
    expect(stepDay('Home', 12, 30)).toBe(0);
    expect(stepDay('End', 12, 30)).toBe(29);
  });

  it('starts from the latest day when none is picked yet', () => {
    expect(stepDay('ArrowLeft', -1, 30)).toBe(28);
  });

  it('leaves other keys to the page', () => {
    expect(stepDay('Tab', 3, 30)).toBeNull();
    expect(stepDay('ArrowLeft', 3, 0)).toBeNull();
  });
});
