import { describe, expect, it } from 'vitest';
import { guidanceFor } from './listen-choices.ts';
import { HeardSpans, addHeard, heardInFull } from './listen-count.ts';
import type { TrackTimes } from './listen-timeline.ts';

const RATE = 1000;
/** A track whose four recordings sit at 1-2, 5-6, 6-7 and 7-8 seconds, with the wait between 2 and 5 */
const track = (card: string, offset = 0): TrackTimes => ({
  index: 0,
  card,
  start: offset,
  cue: offset,
  think: offset + 2000,
  reveal: offset + 5000,
  speech: [
    [offset + 1000, offset + 2000],
    [offset + 5000, offset + 6000],
    [offset + 6000, offset + 7000],
    [offset + 7000, offset + 8000]
  ],
  end: offset + 8500
});

describe('which expressions were heard in full', () => {
  it('counts a track played from start to end', () => {
    const spans = new HeardSpans();
    spans.begin(0);
    spans.reach(4000);
    spans.reach(8500);
    expect(heardInFull(track('a'), spans.list(), RATE)).toBe(true);
  });

  it('still counts a track whose silent wait was skipped (Hear meaning now)', () => {
    const spans = new HeardSpans();
    spans.begin(0);
    spans.reach(3000);
    spans.cut();
    spans.begin(5000);
    spans.reach(8500);
    expect(heardInFull(track('a'), spans.list(), RATE)).toBe(true);
  });

  it('does not count a track whose speech was skipped', () => {
    const spans = new HeardSpans();
    spans.begin(0);
    spans.reach(5500);
    spans.seek(7200, 0.06 * RATE);
    spans.begin(7200);
    spans.reach(8500);
    expect(heardInFull(track('a'), spans.list(), RATE)).toBe(false);
  });

  it('treats a reload at the same position as continuous playback, not a jump', () => {
    const spans = new HeardSpans();
    spans.begin(0);
    spans.reach(5400);
    spans.seek(5420, 0.06 * RATE);
    spans.begin(5420);
    spans.reach(8500);
    expect(heardInFull(track('a'), spans.list(), RATE)).toBe(true);
  });

  it('treats a clock that runs backwards by itself as a jump', () => {
    const spans = new HeardSpans();
    spans.begin(3000);
    spans.reach(2500);
    spans.reach(8500);
    expect(spans.list()).toEqual([[2500, 8500]]);
  });

  it('counts each card once, however many times it was heard', () => {
    const heard = new Set<string>();
    const spans = new HeardSpans();
    spans.begin(0);
    spans.reach(17_000);
    addHeard(heard, [track('a'), track('b', 8500)], spans.list(), RATE);
    addHeard(heard, [track('a'), track('b', 8500)], spans.list(), RATE);
    expect([...heard]).toEqual(['a', 'b']);
  });
});

describe('guidance', () => {
  it('is Guided until the first introduction was heard, then Minimal', () => {
    expect(guidanceFor('auto', false)).toBe('guided');
    expect(guidanceFor('auto', true)).toBe('minimal');
  });

  it('keeps a choice the learner made, Guided included', () => {
    expect(guidanceFor('guided', true)).toBe('guided');
    expect(guidanceFor('minimal', false)).toBe('minimal');
  });
});
