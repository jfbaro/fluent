import { describe, expect, it } from 'vitest';
import { RowHeights, rowAt } from './row-heights.ts';

describe('rows as tall as their text (decision 0103)', () => {
  it('places each row under the ones above it, measured or estimated', () => {
    const rows = new RowHeights(100);
    rows.setWidth(342);
    rows.set('b', 140);
    expect([...rows.offsets(['a', 'b', 'c'])]).toEqual([0, 100, 240, 340]);
  });

  it('says how much a row grew or shrank against the height used for it', () => {
    const rows = new RowHeights(100);
    expect(rows.set('a', 132)).toBe(32);
    expect(rows.set('a', 92)).toBe(-40);
    expect(rows.set('a', 92)).toBe(0);
  });

  it('keeps no height measured at another width', () => {
    const rows = new RowHeights(100);
    rows.setWidth(342);
    rows.set('a', 140);
    expect(rows.setWidth(342)).toBe(false);
    expect(rows.height('a')).toBe(140);
    expect(rows.setWidth(272)).toBe(true);
    expect(rows.height('a')).toBe(100);
  });

  it('finds the row at a point of the list', () => {
    const tops = new RowHeights(100).offsets(['a', 'b', 'c']);
    expect([0, 99, 100, 250, 299, 300, 5000].map((y) => rowAt(tops, y))).toEqual([0, 0, 1, 2, 2, 2, 2]);
    expect(rowAt(new RowHeights(100).offsets([]), 50)).toBe(0);
  });
});
