import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LAYOUT,
  EXITS,
  SWIPE_ICONS,
  assign,
  encodeLayout,
  exitLabel,
  isDefault,
  isLayout,
  RATING_KEYS,
  readSavedLayout,
  ratingOf,
  sideOf,
  swipeOf,
  type SwipeLayout
} from './gestures.ts';

describe('swipe layout', () => {
  it('puts Missed it on the left and Knew it on the right by default', () => {
    expect(DEFAULT_LAYOUT).toEqual({ left: 'missed', right: 'knew' });
    expect(sideOf(DEFAULT_LAYOUT, 'missed')).toBe('left');
    expect(isDefault({ ...DEFAULT_LAYOUT })).toBe(true);
  });

  it('swaps the sides when a rating moves to the side that held the other one', () => {
    const swapped = assign({ ...DEFAULT_LAYOUT }, 'left', 'knew');
    expect(swapped).toEqual({ left: 'knew', right: 'missed' });
    expect(isLayout(swapped)).toBe(true);
    expect(isDefault(swapped)).toBe(false);
    expect(sideOf(swapped, 'missed')).toBe('right');
  });

  it('keeps the layout when the rating is already on that side', () => {
    expect(assign({ ...DEFAULT_LAYOUT }, 'left', 'missed')).toEqual(DEFAULT_LAYOUT);
  });

  it('never loses a rating, whatever sequence of choices', () => {
    let layout: SwipeLayout = { ...DEFAULT_LAYOUT };
    for (let i = 0; i < 50; i++) {
      layout = assign(layout, i % 3 ? 'left' : 'right', i % 2 ? 'knew' : 'missed');
      expect(isLayout(layout)).toBe(true);
    }
  });

  it('rejects stored layouts that are not one rating per side, including the four-way layout from before 0030', () => {
    expect(isLayout({ left: 'effortless', right: 'recalled', up: 'reallyHard', down: 'hide' })).toBe(false);
    expect(isLayout({ left: 'knew', right: 'knew' })).toBe(false);
    expect(isLayout({ left: 'missed' })).toBe(false);
    expect(isLayout({ left: 'missed', right: 'knew', up: 'hide' })).toBe(false);
    expect(isLayout(null)).toBe(false);
  });

  it('encodes the layout for usage statistics', () => {
    expect(encodeLayout(DEFAULT_LAYOUT)).toBe('missed,knew');
    expect(encodeLayout({ left: 'knew', right: 'missed' })).toBe('knew,missed');
  });

  it('keeps a saved two-rating layout', () => {
    expect(readSavedLayout({ left: 'knew', right: 'missed' })).toEqual({
      layout: { left: 'knew', right: 'missed' },
      fourWay: false,
      leftWasEffortless: false
    });
  });

  it('starts a four-way layout from before 0030 at the default, and says whether left was Effortless', () => {
    const oldDefault = { left: 'effortless', right: 'recalled', up: 'reallyHard', down: 'hide' };
    expect(readSavedLayout(oldDefault)).toEqual({ layout: DEFAULT_LAYOUT, fourWay: true, leftWasEffortless: true });
    const custom = { left: 'recalled', right: 'effortless', up: 'reallyHard', down: 'hide' };
    expect(readSavedLayout(custom)).toEqual({ layout: DEFAULT_LAYOUT, fourWay: true, leftWasEffortless: false });
  });

  it('gives the default for a missing or broken layout, with nothing to tell', () => {
    for (const value of [undefined, null, 'missed,knew', { left: 'missed' }]) {
      expect(readSavedLayout(value)).toEqual({ layout: DEFAULT_LAYOUT, fourWay: false, leftWasEffortless: false });
    }
  });
});

describe('swipes and ratings', () => {
  it('gives each side its rating from the layout, and up always Know it by heart', () => {
    expect(ratingOf(DEFAULT_LAYOUT, 'left')).toBe('missed');
    expect(ratingOf(DEFAULT_LAYOUT, 'right')).toBe('knew');
    expect(ratingOf(DEFAULT_LAYOUT, 'up')).toBe('known');
    expect(ratingOf({ left: 'knew', right: 'missed' }, 'up')).toBe('known');
  });

  it('sends a button or key the way its rating swipes, whatever the layout', () => {
    const swapped: SwipeLayout = { left: 'knew', right: 'missed' };
    expect(swipeOf(swapped, 'knew')).toBe('left');
    expect(swipeOf(swapped, 'missed')).toBe('right');
    expect(swipeOf(swapped, 'known')).toBe('up');
  });

  it('keeps one key per rating: 1 Missed it, 2 Knew it, 3 Know it by heart', () => {
    expect(RATING_KEYS).toEqual({ missed: '1', knew: '2', known: '3' });
  });

  it('names every way a card leaves as the card does, Hide card for down, each with an arrow of its own', () => {
    expect(EXITS).toEqual(['left', 'right', 'up', 'down']);
    expect(EXITS.map((exit) => exitLabel(DEFAULT_LAYOUT, exit))).toEqual([
      'missedIt',
      'knewIt',
      'knowItByHeart',
      'hideCard'
    ]);
    expect(EXITS.map((exit) => exitLabel({ left: 'knew', right: 'missed' }, exit))).toEqual([
      'knewIt',
      'missedIt',
      'knowItByHeart',
      'hideCard'
    ]);
    expect(new Set(EXITS.map((exit) => SWIPE_ICONS[exit])).size).toBe(EXITS.length);
  });
});
