import { describe, expect, it } from 'vitest';
import {
  addCount,
  addError,
  addTiming,
  bucketOf,
  emptyDay,
  mergeDay,
  quantile,
  sanitizeDay,
  MAX_ERRORS,
  USAGE_SCHEMA
} from './usage.ts';

describe('usage summaries', () => {
  it('buckets timings by inclusive upper bound, with an open last bucket', () => {
    expect(bucketOf('launchMs', 0)).toBe(0);
    expect(bucketOf('launchMs', 250)).toBe(0);
    expect(bucketOf('launchMs', 251)).toBe(1);
    expect(bucketOf('launchMs', 99_999)).toBe(9);
  });

  it('merges counters, histograms, context and errors', () => {
    const a = emptyDay('2026-12-12');
    addCount(a, 'rate.recalled', 2);
    addTiming(a, 'saveMs', 3);
    addError(a, 'boom', 'app.js:1:2');
    a.context = { platform: 'ios', theme: 'day' };
    const b = emptyDay('2026-12-12');
    addCount(b, 'rate.recalled');
    addCount(b, 'undo.count');
    addTiming(b, 'saveMs', 300);
    addError(b, 'boom', 'app.js:1:2', 2);
    b.context = { theme: 'night' };
    const m = mergeDay(a, b);
    expect(m.counters).toEqual({ 'rate.recalled': 3, 'undo.count': 1 });
    expect(m.timings.saveMs).toEqual([1, 0, 0, 0, 0, 0, 1, 0]);
    expect(m.context).toEqual({ platform: 'ios', theme: 'night' });
    expect(m.errors).toEqual([{ message: 'boom', source: 'app.js:1:2', count: 3 }]);
  });

  it('keeps at most ten distinct errors a day', () => {
    const d = emptyDay('2026-12-12');
    for (let i = 0; i < 15; i++) addError(d, `e${i}`, '');
    expect(d.errors).toHaveLength(MAX_ERRORS);
  });

  it('reads quantiles from merged histograms', () => {
    const d = emptyDay('2026-12-12');
    for (const v of [100, 200, 300, 400, 9000]) addTiming(d, 'launchMs', v);
    expect(quantile('launchMs', d.timings.launchMs, 0.5)).toBe(500);
    expect(quantile('launchMs', d.timings.launchMs, 0.9)).toBe(Infinity);
    expect(quantile('launchMs', undefined, 0.5)).toBeNull();
  });

  it('accepts a well-formed day and drops unknown fields', () => {
    const d = emptyDay('2026-12-12');
    addCount(d, 'screen.library', 4);
    addTiming(d, 'audioStartMs', 120);
    const raw = {
      ...d,
      counters: { ...d.counters, 'BAD NAME': 1, 'rate.recalled': -1 },
      context: {
        platform: 'android',
        gestures: 'recalled,effortless,reallyHard,hide',
        viewport: 390,
        secret: 'x',
        theme: 'purple'
      },
      extra: true
    };
    const clean = sanitizeDay(JSON.parse(JSON.stringify(raw)));
    expect(clean?.counters).toEqual({ 'screen.library': 4 });
    expect(clean?.context).toEqual({
      platform: 'android',
      gestures: 'recalled,effortless,reallyHard,hide',
      viewport: 390
    });
    expect(clean?.timings.audioStartMs?.[2]).toBe(1);
  });

  it('rejects malformed days', () => {
    expect(sanitizeDay(null)).toBeNull();
    expect(sanitizeDay({ schema: USAGE_SCHEMA + 1, day: '2026-12-12' })).toBeNull();
    expect(sanitizeDay({ schema: USAGE_SCHEMA, day: '12/12/2026' })).toBeNull();
    expect(sanitizeDay({ ...emptyDay('2026-12-12'), timings: { launchMs: [1, 2] } })).toBeNull();
    expect(sanitizeDay({ ...emptyDay('2026-12-12'), timings: { launchMs: new Array(10).fill(0.5) } })).toBeNull();
  });

  it('refuses a gesture layout that is not one action per direction', () => {
    expect(
      sanitizeDay({ ...emptyDay('2026-12-12'), context: { gestures: 'hide,hide,hide,hide' } })?.context.gestures
    ).toBeUndefined();
    expect(
      sanitizeDay({ ...emptyDay('2026-12-12'), context: { gestures: 'jump,recalled,reallyHard,hide' } })?.context
        .gestures
    ).toBeUndefined();
  });
});
