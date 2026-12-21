import { describe, expect, it } from 'vitest';
import type { CardRecord } from '@fluent/shared/catalog';
import { clipCount, searchCards } from './catalog.ts';

const card = (i: string, t: string, m: string): CardRecord => ({ i, t, m, x: '', c: 0, p: 1, r: 1 });

describe('catalog', () => {
  const cards = [card('en-1', 'circle back', 'return to a topic later'), card('en-2', 'touch base', 'make contact')];

  it('finds cards by expression, meaning or exact ID', () => {
    expect(searchCards(cards, 'Circle').map((c) => c.i)).toEqual(['en-1']);
    expect(searchCards(cards, 'contact').map((c) => c.i)).toEqual(['en-2']);
    expect(searchCards(cards, 'en-2').map((c) => c.i)).toEqual(['en-2']);
    expect(searchCards(cards, 'en-')).toEqual([]);
  });

  it('finds published punctuation with either kind of apostrophe', () => {
    const entry = card('en-3', 'one’s own', 'it’s yours');
    expect(searchCards([entry], "one's")).toEqual([entry]);
    expect(searchCards([entry], "it's")).toEqual([entry]);
    expect(searchCards([entry], 'it’s')).toEqual([entry]);
  });

  it('finds every card for an empty search; the list shows them a page at a time', () => {
    expect(searchCards(cards, '  ')).toHaveLength(2);
  });

  it('counts the recorded clips of a card', () => {
    const ref: [string, string, number] = ['u', 's', 1];
    expect(clipCount({ 'en-1': { t: ref, x: ref } }, 'en-1')).toBe(2);
    expect(clipCount({}, 'en-1')).toBe(0);
  });
});
