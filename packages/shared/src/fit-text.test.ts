import { describe, expect, it } from 'vitest';
import { largestFit, wholeWords } from './fit-text.ts';

/** Text 250 px wide at full size, in a space `room` px wide; it scales with the font size */
const fitsIn =
  (room: number, width = 250) =>
  (scale: number) =>
    width * scale <= room;

describe('largestFit', () => {
  it('finds the largest hundredth that fits, never one a hair too big', () => {
    expect(largestFit(0.7, 0.99, fitsIn(200))).toBe(0.8);
    expect(largestFit(0.7, 0.99, fitsIn(203, 205))).toBe(0.99);
    expect(largestFit(0.5, 0.99, fitsIn(199))).toBe(0.79);
  });
  it('says so when even the floor is too big', () => {
    expect(largestFit(0.8, 0.99, fitsIn(150))).toBeNull();
  });
  it('tries only a handful of sizes', () => {
    let tries = 0;
    largestFit(0.65, 0.99, (scale) => (tries++, fitsIn(180)(scale)));
    expect(tries).toBeLessThanOrEqual(8);
  });
  it('works on a range of one size, and on an empty range', () => {
    expect(largestFit(0.8, 0.8, fitsIn(200))).toBe(0.8);
    expect(largestFit(0.9, 0.8, fitsIn(1000))).toBeNull();
  });
});

it('keeps the parts of a compound together without changing addresses, dates or punctuation', () => {
  expect(wholeWords('co-operate one-on-one sous‐traitant café-bar 3-D')).toBe(
    'co‑operate one‑on‑one sous‑traitant café‑bar 3‑D'
  );
  const plain = 'a - b 2026-12-16 022ca4df-05c7-4c2f-b966-a28cd1f8b24b j-b@example.com https://example.com/two-parts';
  expect(wholeWords(plain)).toBe(plain);
});
