import { describe, expect, it } from 'vitest';
import type { UsageReport } from '@fluent/shared/api';
import {
  choicesChanged,
  dailySeries,
  layoutName,
  planShares,
  scaleTop,
  shares,
  sharesKeeping,
  timing,
  timingPair
} from './usage-view.ts';

describe('usage page', () => {
  it('gives each entry its share of the group', () => {
    expect(
      shares([
        ['a', 1],
        ['b', 3]
      ]).map((s) => s.share)
    ).toEqual([0.25, 0.75]);
    expect(shares([['a', 0]])[0]!.share).toBe(0);
  });

  it('keeps old choices only while the period still holds some', () => {
    const rows = sharesKeeping(2, [
      ['Knew it', 4],
      ['Missed it', 0],
      ['Effortless', 0],
      ['Recalled', 2]
    ]);
    expect(rows.map((r) => r.label)).toEqual(['Knew it', 'Missed it', 'Recalled']);
  });

  it('fills every day of the period, quiet days included', () => {
    const report = {
      days: 3,
      from: '2026-12-11',
      daily: [{ day: '2026-12-12', learners: 1, sessions: 2, activeMs: 60_000, reviews: 9 }]
    } as UsageReport;
    const series = dailySeries(report);
    expect(series.map((d) => d.day)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
    expect(series.map((d) => d.reviews)).toEqual([0, 9, 0]);
  });

  it('says timings and layouts in words', () => {
    expect(timing({ counts: null, p50: null, p90: null })).toBe('–');
    expect(timing({ counts: [1], p50: 250, p90: 1000 })).toBe('≤\u00a0250\u00a0ms median, ≤\u00a01\u00a0s for 9 in 10');
    expect(timingPair({ counts: [1], p50: 250, p90: 1000 })).toBe('≤\u00a0250\u00a0ms, ≤\u00a01\u00a0s');
    expect(timingPair(undefined)).toBe('–');
    expect(layoutName('missed,knew')).toBe('Left: Missed it\u00a0· Right: Knew it');
    expect(layoutName('unknown')).toBe('Not reported yet');
  });

  it('rounds the scale of a chart up to a top whose half is whole too', () => {
    expect(scaleTop(0)).toBe(2);
    expect(scaleTop(7)).toBe(8);
    expect(scaleTop(13)).toBe(20);
    expect(scaleTop(42)).toBe(60);
    expect(scaleTop(172)).toBe(200);
    expect(scaleTop(200)).toBe(200);
  });

  it('names the choices learners changed, most changed first, and leaves out the rest', () => {
    const s = { counters: { 'setting.newPerDay': 1, 'setting.appearance': 3, 'setting.tipsLeft': 9 }, timings: {} };
    expect(choicesChanged(s as never).map((r) => [r.label, r.value])).toEqual([
      ['Appearance', 3],
      ['New cards per day', 1]
    ]);
    expect(choicesChanged(undefined)).toEqual([]);
  });

  it('lists days with a plan from finished to none done', () => {
    const rows = planShares({ finished: 6, most: 1, half: 1, some: 1, none: 1 });
    expect(rows.map((r) => r.label)).toEqual([
      'Finished',
      'Three quarters or more',
      'Half or more',
      'Less than half',
      'None done'
    ]);
    expect(rows[0]?.share).toBe(0.6);
  });
});
