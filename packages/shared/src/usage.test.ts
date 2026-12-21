import { describe, expect, it } from 'vitest';
import {
  daypart,
  addCount,
  addError,
  addFault,
  addTiming,
  bucketOf,
  emptyDay,
  mergeDay,
  quantile,
  ratingsIn,
  sanitizeDay,
  COUNTED_CHOICES,
  FAULT_KINDS,
  HOT_SPOTS_PER_DAY,
  MAX_ERRORS,
  MAX_FAULTS,
  USAGE_SCHEMA
} from './usage.ts';
import { COUNTER_NOTES, FAULT_NOTES } from './usage-notes.ts';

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
    addTiming(d, 'listenStartMs', 1200);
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
    expect(clean?.timings.listenStartMs?.[2]).toBe(1);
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

  it('keeps a two-rating layout and refuses one that gives a rating both sides', () => {
    const layoutOf = (gestures: string) =>
      sanitizeDay({ ...emptyDay('2026-12-13'), context: { gestures } })?.context.gestures;
    expect(layoutOf('missed,knew')).toBe('missed,knew');
    expect(layoutOf('knew,missed')).toBe('knew,missed');
    expect(layoutOf('knew,knew')).toBeUndefined();
    // Since decision 0130: the action of left, right, up and down, each once
    expect(layoutOf('missed,knew,known,hide')).toBe('missed,knew,known,hide');
    expect(layoutOf('hide,known,knew,missed')).toBe('hide,known,knew,missed');
    expect(layoutOf('missed,knew,known,known')).toBeUndefined();
    expect(layoutOf('missed,knew,hide')).toBeUndefined();
  });

  it('counts the ratings of a day, today’s two and the three from before two ratings', () => {
    expect(ratingsIn({ 'rate.knew': 4, 'rate.missed': 2, 'rate.new': 3 })).toBe(6);
    expect(ratingsIn({ 'rate.effortless': 1, 'rate.recalled': 2, 'rate.reallyHard': 3, 'rate.knew': 1 })).toBe(7);
    expect(ratingsIn({})).toBe(0);
  });
});

describe('part of day', () => {
  it('splits the local day into morning, afternoon, evening and night', () => {
    expect([0, 4, 5, 11, 12, 17, 18, 22, 23].map(daypart)).toEqual([
      'night',
      'night',
      'morning',
      'morning',
      'afternoon',
      'afternoon',
      'evening',
      'evening',
      'night'
    ]);
  });
});

describe('study statistics', () => {
  it('keeps the plan numbers and the new histograms, and drops values out of range', () => {
    const day = emptyDay('2026-12-12');
    addTiming(day, 'thinkMs', 4200);
    addTiming(day, 'sessionMs', 400_000);
    day.context = { planSize: 25, overdue: 3, learned: 140 };
    const clean = sanitizeDay(JSON.parse(JSON.stringify(day)));
    expect(clean?.context).toEqual({ planSize: 25, overdue: 3, learned: 140 });
    expect(clean?.timings.thinkMs?.[bucketOf('thinkMs', 4200)]).toBe(1);
    expect(clean?.timings.sessionMs?.[bucketOf('sessionMs', 400_000)]).toBe(1);
    const bad = sanitizeDay({ ...JSON.parse(JSON.stringify(day)), context: { planSize: -1, learned: 1e9 } });
    expect(bad?.context).toEqual({});
  });
});

describe('statistics from decision 0064', () => {
  it('keeps how much of the plan was done, and tap response', () => {
    const day = emptyDay('2026-12-13');
    addTiming(day, 'tapMs', 180);
    day.context = { planDone: 7, planTotal: 20 };
    const clean = sanitizeDay(JSON.parse(JSON.stringify(day)));
    expect(clean?.context).toEqual({ planDone: 7, planTotal: 20 });
    expect(clean?.timings.tapMs?.[bucketOf('tapMs', 180)]).toBe(1);
    expect(sanitizeDay({ ...JSON.parse(JSON.stringify(day)), context: { planDone: -2 } })?.context).toEqual({});
  });

  it('explains every setting and Listen counter, and names no expression or list', () => {
    for (const key of COUNTED_CHOICES) expect(COUNTER_NOTES[`setting.${key}`]).toBeTruthy();
    const listen = Object.keys(COUNTER_NOTES).filter((name) => name.startsWith('listen.'));
    expect(listen.sort()).toEqual(
      ['listen.finished', 'listen.locked', 'listen.opened', 'listen.playMs', 'listen.resumed', 'listen.started'].sort()
    );
  });

  it('accepts a busy day that uses more counters than before', () => {
    const day = emptyDay('2026-12-13');
    const letters = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));
    for (let i = 0; i < 200; i++) addCount(day, `screen.${letters(i)}`);
    expect(Object.keys(sanitizeDay(JSON.parse(JSON.stringify(day)))?.counters ?? {})).toHaveLength(200);
  });
});

describe('faults (decision 0116)', () => {
  const fault = { kind: 'script', name: 'TypeError', where: 'index-B1c2D3e4.js:1:2345', generation: 12 } as const;
  const roundTrip = (day: unknown) => sanitizeDay(JSON.parse(JSON.stringify(day)));

  it('adds one fault to the same kind, name, place and release, and keeps at most twenty a day', () => {
    const day = emptyDay('2026-12-14');
    addFault(day, fault);
    addFault(day, fault, 2);
    addFault(day, { ...fault, generation: 13 });
    expect(day.faults).toEqual([
      { ...fault, count: 3 },
      { ...fault, generation: 13, count: 1 }
    ]);
    for (let i = 0; i < 30; i++) addFault(day, { ...fault, where: `index-B1c2D3e4.js:1:${i}` });
    expect(day.faults).toHaveLength(MAX_FAULTS);
    addFault(day, fault, 0);
    expect(day.faults?.[0]?.count).toBe(3);
  });

  it('merges faults, and reads a day stored before faults or errors existed', () => {
    const a = emptyDay('2026-12-14');
    addFault(a, fault);
    const b = emptyDay('2026-12-14');
    addFault(b, fault, 4);
    addFault(b, { kind: 'crash', name: '', where: 'study', generation: 12 });
    const old = { ...emptyDay('2026-12-14') } as Partial<ReturnType<typeof emptyDay>>;
    delete old.errors;
    const merged = mergeDay(mergeDay(a, b), old as ReturnType<typeof emptyDay>);
    expect(merged.faults).toEqual([
      { ...fault, count: 5 },
      { kind: 'crash', name: '', where: 'study', generation: 12, count: 1 }
    ]);
  });

  it('keeps a fault only when every field fits its pattern, so no text, address or stack gets through', () => {
    const day = emptyDay('2026-12-14');
    const ok = [
      fault,
      { kind: 'worker', name: '', where: 'sw.js:1:300', generation: 0 },
      { kind: 'offline', name: 'TypeError', where: 'assets', generation: 9 },
      { kind: 'launch', name: '', where: '', generation: 12 }
    ];
    const bad = [
      { ...fault, kind: 'other' },
      { ...fault, name: 'Cannot read properties of undefined' },
      { ...fault, name: 'typeError' },
      { ...fault, where: 'https://fluent.example/assets/index.js:1:2' },
      { ...fault, where: 'jean@example.com' },
      { ...fault, where: 'index.js' },
      { ...fault, where: 'Study' },
      { ...fault, generation: -1 },
      { ...fault, generation: 1.5 },
      { ...fault, count: 0 },
      { ...fault, count: 2.5 },
      'TypeError',
      null
    ];
    const raw = {
      ...day,
      faults: [
        ...ok.map((f) => ({ ...f, count: 2 })),
        ...bad.map((f) => (typeof f === 'object' && f ? { count: 1, ...f } : f))
      ]
    };
    expect(roundTrip(raw)?.faults).toEqual(ok.map((f) => ({ ...f, count: 2 })));
  });

  it('reads at most twenty faults from a phone', () => {
    const raw = {
      ...emptyDay('2026-12-14'),
      faults: Array.from({ length: 40 }, (_, i) => ({ ...fault, where: `index-B1c2D3e4.js:1:${i}`, count: 1 }))
    };
    expect(roundTrip(raw)?.faults).toHaveLength(MAX_FAULTS);
  });

  it('keeps the browser, the system and what an update waits for, in their short forms only', () => {
    const day = emptyDay('2026-12-14');
    day.context = { browser: 'safari 26', os: 'ios 26', updateWaits: 'space' };
    expect(roundTrip(day)?.context).toEqual({ browser: 'safari 26', os: 'ios 26', updateWaits: 'space' });
    const odd = {
      ...day,
      context: {
        browser: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)',
        os: 'ios 18.6.2',
        updateWaits: 'later'
      }
    };
    expect(roundTrip(odd)?.context).toEqual({});
    expect(roundTrip({ ...day, context: { browser: 'chrome', os: 'android' } })?.context).toEqual({
      browser: 'chrome',
      os: 'android'
    });
  });

  it('explains every kind of fault', () => {
    expect(Object.keys(FAULT_NOTES).sort()).toEqual([...FAULT_KINDS].sort());
  });
});

describe('hot spots (decision 0483)', () => {
  const roundTrip = (day: unknown) => sanitizeDay(JSON.parse(JSON.stringify(day)));

  it('keeps moves between screens, taps on named controls and where the app was put away', () => {
    const day = emptyDay('2026-12-21');
    for (const name of ['path.study.library', 'tap.library.expression', 'exit.sign-in-code', 'tap.study.rate-knew'])
      addCount(day, name);
    addCount(day, 'path.study.library');
    for (const bad of ['path.study', 'tap.Library.x', 'exit.study.more', 'path.study.u-12ab.x', 'tap.study.Note 1'])
      addCount(day, bad);
    expect(roundTrip(day)?.counters).toEqual({
      'path.study.library': 2,
      'tap.library.expression': 1,
      'exit.sign-in-code': 1,
      'tap.study.rate-knew': 1
    });
  });

  it('keeps at most 64 different hot spots a day, on the phone and on the server, and adds to those it has', () => {
    const day = emptyDay('2026-12-21');
    const name = (i: number) => `tap.study.c${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}`;
    for (let i = 0; i < 100; i++) addCount(day, name(i));
    addCount(day, name(0), 4);
    addCount(day, 'rate.knew');
    expect(Object.keys(day.counters)).toHaveLength(HOT_SPOTS_PER_DAY + 1);
    expect(day.counters[name(0)]).toBe(5);
    const more = emptyDay('2026-12-21');
    for (let i = 50; i < 100; i++) addCount(more, name(i));
    expect(Object.keys(mergeDay(day, more).counters)).toHaveLength(HOT_SPOTS_PER_DAY + 1);

    const sent = emptyDay('2026-12-21');
    for (let i = 0; i < 100; i++) sent.counters[name(i)] = 1;
    for (let i = 0; i < 150; i++) sent.counters[`screen.s${name(i).slice(-2)}`] = 1;
    const kept = Object.keys(roundTrip(sent)?.counters ?? {});
    expect(kept.filter((k) => k.startsWith('tap.'))).toHaveLength(HOT_SPOTS_PER_DAY);
    expect(kept.filter((k) => k.startsWith('screen.'))).toHaveLength(150);
  });

  it('explains each family of hot spots', () => {
    for (const family of ['path.<from>.<to>', 'tap.<screen>.<control>', 'exit.<screen>'])
      expect(COUNTER_NOTES[family]).toBeTruthy();
  });
});
