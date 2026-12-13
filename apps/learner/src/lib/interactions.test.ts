import { describe, expect, it } from 'vitest';
import { Interactions } from './interactions.ts';

describe('tap response', () => {
  it('counts an interaction once, at its slowest entry, when the next one begins', () => {
    const taps = new Interactions();
    expect(taps.add(7, 40)).toBeNull();
    expect(taps.add(7, 96)).toBeNull();
    expect(taps.add(7, 56)).toBeNull();
    expect(taps.add(8, 24)).toBe(96);
    expect(taps.finish()).toBe(24);
  });

  it('keeps a swipe whose first and last entries arrive far apart as one interaction', () => {
    const taps = new Interactions();
    taps.add(3, 32);
    expect(taps.add(3, 120)).toBeNull();
    expect(taps.finish()).toBe(120);
  });

  it('ignores entries without an interaction id, and finishes nothing twice', () => {
    const taps = new Interactions();
    expect(taps.add(0, 300)).toBeNull();
    expect(taps.finish()).toBeNull();
    taps.add(5, 64);
    expect(taps.finish()).toBe(64);
    expect(taps.finish()).toBeNull();
  });
});
