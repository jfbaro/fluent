import { describe, expect, it } from 'vitest';
import type { CardRecord } from '@fluent/shared/catalog';
import { SHOWN_MAX, clipCount, searchCards } from './catalog.ts';

const card = (i: string, t: string, m: string): CardRecord => ({ i, t, m, x: '', c: 0, p: 1, r: 1 });

describe('catalog', () => {
  const cards = [card('en-1', 'circle back', 'return to a topic later'), card('en-2', 'touch base', 'make contact')];

  it('finds cards by expression, meaning or exact ID', () => {
    expect(searchCards(cards, 'Circle').map((c) => c.i)).toEqual(['en-1']);
    expect(searchCards(cards, 'contact').map((c) => c.i)).toEqual(['en-2']);
    expect(searchCards(cards, 'en-2').map((c) => c.i)).toEqual(['en-2']);
    expect(searchCards(cards, 'en-')).toEqual([]);
  });

  it('shows at most the first SHOWN_MAX', () => {
    const many = Array.from({ length: SHOWN_MAX + 5 }, (_, n) => card(`en-${n}`, `term ${n}`, ''));
    expect(searchCards(many, '')).toHaveLength(SHOWN_MAX);
  });

  it('counts the recorded clips of a card', () => {
    const ref: [string, string, number] = ['u', 's', 1];
    expect(clipCount({ 'en-1': { t: ref, x: ref } }, 'en-1')).toBe(2);
    expect(clipCount({}, 'en-1')).toBe(0);
  });
});
