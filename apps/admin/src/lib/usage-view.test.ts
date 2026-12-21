import { describe, expect, it } from 'vitest';
import type { UsageReport } from '@fluent/shared/api';
import {
  choicesChanged,
  dailySeries,
  hotSpots,
  layoutName,
  planShares,
  scaleTop,
  shares,
  sharesKeeping,
  timing,
  timingCell,
  releaseName
} from './usage-view.ts';

describe('usage page', () => {
  it('names hot spots by their screens and control, most counted first (0483)', () => {
    const totals = {
      counters: {
        'path.study.library': 3,
        'path.library.expression': 5,
        'tap.study.see-progress': 2,
        'screen.study': 9
      },
      timings: {} as never
    };
    expect(hotSpots(totals, 'path', 1)).toEqual([{ label: 'Library › Expression', value: 5, share: 1 }]);
    expect(hotSpots(totals, 'tap', 10).map((r) => r.label)).toEqual(['Study › See progress']);
    expect(hotSpots(totals, 'exit', 10)).toEqual([]);
  });

  it('gives each entry its share of the group', () => {
    expect(
      shares([
        ['a', 1],
        ['b', 3]
      ]).map((s) => s.share)
    ).toEqual([0.25, 0.75]);
    expect(shares([['a', 0]])[0]!.share).toBe(0);
  });

  it('counts every install when two releases show the same generation (R245)', () => {
    const reports: [string, number][] = [
      ['12·83ab1730', 3],
      ['11·da57b7a3', 5],
      ['12·af395ef0', 2]
    ];
    expect(shares(reports.map(([release, count]) => [releaseName(release), count]))).toEqual([
      { label: 'Generation 12', value: 5, share: 0.5 },
      { label: 'Generation 11', value: 5, share: 0.5 }
    ]);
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
    expect(timing({ counts: [1], p50: 600_000, p90: null })).toBe('≤\u00a010\u00a0min median');
    expect(timingCell({ counts: [1], p50: 250, p90: 1000 })).toEqual({
      median: '≤\u00a0250\u00a0ms',
      most: '9 in 10 ≤\u00a01\u00a0s'
    });
    expect(timingCell({ counts: [1], p50: 250, p90: null })).toEqual({ median: '≤\u00a0250\u00a0ms', most: null });
    expect(timingCell(undefined)).toEqual({ median: '–', most: null });
    expect(layoutName('missed,knew')).toBe('Left:\u00a0Missed\u00a0it\u00a0· Right:\u00a0Knew\u00a0it');
    expect(layoutName('knew,hide,known,missed')).toBe(
      'Left:\u00a0Knew\u00a0it\u00a0· Right:\u00a0Hide\u00a0· Up:\u00a0Mastered\u00a0· Down:\u00a0Missed\u00a0it'
    );
    expect(layoutName('unknown')).toBe('Not reported yet');
  });

  it('names a release by its generation', () => {
    expect(releaseName('8·09fbd17a')).toBe('Generation 8');
    expect(releaseName('unknown')).toBe('unknown');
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
