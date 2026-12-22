// The weekly report counts what it says it counts (0517).
import { describe, expect, it } from 'vitest';
import { failedTests, finishedFulls, median, onlyMachinery, repairs, reportOf, troubled } from './weekly-report.mjs';

const full = (id, at, green, commit = `c${id}`) => ({ id, at, green, commit });
const pull = (number, mergedAt) => ({ number, openedAt: mergedAt - 600_000, mergedAt });

describe('the weekly report', () => {
  it('counts a Full as green only when its first attempt passed, and leaves out the cancelled', () => {
    const run = (id, conclusion, run_attempt = 1) => ({
      id,
      conclusion,
      run_attempt,
      head_sha: 'a',
      created_at: '2026-12-21T00:00:00Z'
    });
    const runs = [run(4, null), run(3, 'success', 2), run(2, 'cancelled'), run(1, 'success')];
    expect(finishedFulls(runs).map(({ id, green }) => [id, green])).toEqual([
      [3, false],
      [1, true]
    ]);
  });

  it('counts as repairs what merged from a red Full to the next green one, or until now', () => {
    const fulls = [
      full(5, 500, false),
      full(4, 400, true),
      full(3, 300, false),
      full(2, 200, false),
      full(1, 100, true)
    ];
    const pulls = [pull(1, 150), pull(2, 250), pull(3, 350), pull(4, 450), pull(5, 550)];
    expect(repairs(fulls, pulls).map(({ number }) => number)).toEqual([2, 3, 5]);
  });

  it('tells a repair of the app from one of the tests, the tools or the documents', () => {
    expect(onlyMachinery(['tests/browser/study.spec.ts', 'docs/done.md', 'worker/src/http.test.ts'])).toBe(true);
    expect(onlyMachinery(['tests/browser/study.spec.ts', 'apps/learner/src/App.svelte'])).toBe(false);
  });

  it('reads the failed tests of a log once each', () => {
    const log = [
      '2026-12-22T01:00:00.0Z   ✓  1 [chrome] › tests/browser/study.spec.ts:10:3 › rating › Undo works (1.2s)',
      '2026-12-22T01:00:00.0Z   ✘  2 [safari] › tests/browser/study.spec.ts:20:3 › rating › Hide works (R9) (4.2s)',
      '2026-12-22T01:00:00.0Z   ✘  3 [safari] › tests/browser/study.spec.ts:20:3 › rating › Hide works (R9) (1.1m)'
    ].join('\n');
    expect(failedTests(log)).toEqual(['rating › Hide works (R9) (tests/browser/study.spec.ts, safari)']);
  });

  it('puts first a test that passed and failed on the same commit, and counts runs, not parts', () => {
    const fulls = [full(3, 3, true, 'same'), full(2, 2, false, 'same'), full(1, 1, false, 'other')];
    const failures = [
      { run: 1, commit: 'other', test: 'broken' },
      { run: 2, commit: 'same', test: 'broken' },
      { run: 2, commit: 'other', test: 'often' },
      { run: 2, commit: 'other', test: 'often' }
    ];
    expect(troubled(fulls, failures)).toEqual([
      { test: 'broken', flaky: true, runs: 2 },
      { test: 'often', flaky: false, runs: 1 }
    ]);
  });

  it('finds the middle of an odd, an even and an empty list', () => {
    expect([median([3, 1, 2]), median([4, 1, 2, 3]), median([])]).toEqual([2, 2.5, null]);
  });

  it('says met, missed or no data beside each target, and lists only budgets nearly full', () => {
    const quiet = {
      day: '2026-12-28',
      fulls: [],
      pulls: [],
      repaired: [],
      tests: [],
      sizes: [],
      updates: [],
      found: {}
    };
    const empty = reportOf(quiet);
    expect(empty).toContain('| 0 of 0 | No data |');
    expect(empty).toContain('| none merged | No data |');
    expect(empty).toContain('Not measured');
    const week = reportOf({
      ...quiet,
      fulls: [full(2, 2, true), full(1, 1, false)],
      pulls: [pull(1, 9_000_000)],
      repaired: [{ ...pull(1, 9_000_000), files: ['tests/a.spec.ts'] }],
      sizes: [
        { budget: 'scripts', size: '99 KB', limit: '100 KB', used: 0.99 },
        { budget: 'fonts', size: '50 KB', limit: '100 KB', used: 0.5 }
      ]
    });
    expect(week).toContain('| 1 of 2 | Missed |');
    expect(week).toContain('| 10 min, 0 of 1 slower | Met |');
    expect(week).toContain('- scripts: 99 KB of 100 KB (99%)');
    expect(week).not.toContain('fonts');
  });
});
