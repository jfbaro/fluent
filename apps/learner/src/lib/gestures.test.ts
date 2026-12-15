import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  DEFAULT_LAYOUT,
  EXITS,
  SWIPE_ICONS,
  actionOf,
  assign,
  encodeLayout,
  exitLabel,
  exitOf,
  isDefault,
  isLayout,
  RATING_KEYS,
  readSavedLayout,
  ratingOf,
  type SwipeLayout
} from './gestures.ts';

describe('swipe layout', () => {
  it('puts Missed it left, Knew it right, Know it by heart up and Hide card down by default', () => {
    expect(DEFAULT_LAYOUT).toEqual({ left: 'missed', right: 'knew', up: 'known', down: 'hide' });
    expect(exitOf(DEFAULT_LAYOUT, 'missed')).toBe('left');
    expect(isDefault({ ...DEFAULT_LAYOUT })).toBe(true);
  });

  it('swaps two swipes when an action moves to the swipe that held another one', () => {
    const swapped = assign({ ...DEFAULT_LAYOUT }, 'left', 'knew');
    expect(swapped).toEqual({ left: 'knew', right: 'missed', up: 'known', down: 'hide' });
    expect(isLayout(swapped)).toBe(true);
    expect(isDefault(swapped)).toBe(false);
    expect(exitOf(swapped, 'missed')).toBe('right');
  });

  it('lets any action take any swipe, up and down included, and the one that was there takes its old swipe', () => {
    const hideOnTheLeft = assign({ ...DEFAULT_LAYOUT }, 'left', 'hide');
    expect(hideOnTheLeft).toEqual({ left: 'hide', right: 'knew', up: 'known', down: 'missed' });
    const knewUp = assign({ ...DEFAULT_LAYOUT }, 'up', 'knew');
    expect(knewUp).toEqual({ left: 'missed', right: 'known', up: 'knew', down: 'hide' });
  });

  it('keeps the layout when the action is already on that swipe', () => {
    expect(assign({ ...DEFAULT_LAYOUT }, 'down', 'hide')).toEqual(DEFAULT_LAYOUT);
  });

  it('never loses an action, whatever sequence of choices', () => {
    let layout: SwipeLayout = { ...DEFAULT_LAYOUT };
    for (let i = 0; i < 200; i++) {
      layout = assign(layout, EXITS[i % 4]!, ACTIONS[(i * 7 + (i >> 2)) % 4]!);
      expect(isLayout(layout)).toBe(true);
      expect(new Set(EXITS.map((e) => layout[e])).size).toBe(4);
    }
  });

  it('rejects stored layouts that are not one action per swipe, including the four-way layout from before 0030', () => {
    expect(isLayout({ left: 'effortless', right: 'recalled', up: 'reallyHard', down: 'hide' })).toBe(false);
    expect(isLayout({ left: 'knew', right: 'knew', up: 'known', down: 'hide' })).toBe(false);
    expect(isLayout({ left: 'missed', right: 'knew', up: 'known', down: 'known' })).toBe(false);
    expect(isLayout({ left: 'missed', right: 'knew' })).toBe(false);
    expect(isLayout({ left: 'missed', right: 'knew', up: 'hide' })).toBe(false);
    expect(isLayout(null)).toBe(false);
  });

  it('encodes the layout for usage statistics', () => {
    expect(encodeLayout(DEFAULT_LAYOUT)).toBe('missed,knew,known,hide');
    expect(encodeLayout({ left: 'knew', right: 'hide', up: 'missed', down: 'known' })).toBe('knew,hide,missed,known');
  });

  it('keeps a saved four-action layout', () => {
    const saved = { left: 'hide', right: 'knew', up: 'known', down: 'missed' };
    expect(readSavedLayout(saved)).toEqual({ layout: saved, fourWay: false, leftWasEffortless: false });
  });

  it('keeps a layout saved with two sides (before 0125) as it was: its up and down never moved', () => {
    expect(readSavedLayout({ left: 'knew', right: 'missed' })).toEqual({
      layout: { left: 'knew', right: 'missed', up: 'known', down: 'hide' },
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
    for (const value of [
      undefined,
      null,
      'missed,knew',
      { left: 'missed' },
      { left: 'knew', right: 'knew' },
      { left: 'missed', right: 'knew', up: 'known', down: 'known' }
    ]) {
      expect(readSavedLayout(value)).toEqual({ layout: DEFAULT_LAYOUT, fourWay: false, leftWasEffortless: false });
    }
  });
});

describe('swipes and actions', () => {
  it('gives each swipe its action from the layout', () => {
    expect(actionOf(DEFAULT_LAYOUT, 'left')).toBe('missed');
    expect(actionOf(DEFAULT_LAYOUT, 'up')).toBe('known');
    expect(actionOf(DEFAULT_LAYOUT, 'down')).toBe('hide');
    const mine: SwipeLayout = { left: 'hide', right: 'known', up: 'knew', down: 'missed' };
    expect(ratingOf(mine, 'left')).toBeNull();
    expect(ratingOf(mine, 'right')).toBe('known');
    expect(ratingOf(mine, 'down')).toBe('missed');
  });

  it('sends a button or key the way its action swipes, whatever the layout', () => {
    const mine: SwipeLayout = { left: 'hide', right: 'known', up: 'knew', down: 'missed' };
    expect(exitOf(mine, 'knew')).toBe('up');
    expect(exitOf(mine, 'missed')).toBe('down');
    expect(exitOf(mine, 'known')).toBe('right');
    expect(exitOf(mine, 'hide')).toBe('left');
  });

  it('keeps one key per rating: 1 Missed it, 2 Knew it, 3 Know it by heart', () => {
    expect(RATING_KEYS).toEqual({ missed: '1', knew: '2', known: '3' });
  });

  it('names every way a card leaves as the card does, each with an arrow of its own', () => {
    expect(EXITS).toEqual(['left', 'right', 'up', 'down']);
    expect(EXITS.map((exit) => exitLabel(DEFAULT_LAYOUT, exit))).toEqual([
      'missedIt',
      'knewIt',
      'knowItByHeart',
      'hideCard'
    ]);
    const mine: SwipeLayout = { left: 'knew', right: 'hide', up: 'missed', down: 'known' };
    expect(EXITS.map((exit) => exitLabel(mine, exit))).toEqual(['knewIt', 'hideCard', 'missedIt', 'knowItByHeart']);
    expect(new Set(EXITS.map((exit) => SWIPE_ICONS[exit])).size).toBe(EXITS.length);
  });
});
