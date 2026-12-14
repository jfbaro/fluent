import { describe, expect, it } from 'vitest';
import { checkProblems, PROMOTE_JOB } from './release-checks.ts';

let id = 0;
const run = (name: string, conclusion: string | null = 'success', status = 'completed') => ({
  id: ++id,
  name,
  status,
  conclusion
});
const journeys = (conclusion = 'success') =>
  ['chrome', 'safari'].flatMap((b) => [1, 2, 3, 4].map((n) => run(`Every journey / ${b}, part ${n}`, conclusion)));
const green = () => [
  run('Format, types, unused code, unit tests, build'),
  run('Smoke journeys', 'skipped'),
  run('Lighthouse, installability, security headers, bundle size'),
  run('Secrets in the whole history'),
  ...journeys()
];

describe('the checks a release needs', () => {
  it('passes a commit whose checks are all green and whose journeys ran in both browsers', () => {
    expect(checkProblems(green())).toEqual([]);
  });

  it('refuses a commit whose full run has not happened, or ran in one browser only', () => {
    expect(checkProblems(green().filter((r) => !r.name.startsWith('Every journey')))).toEqual([
      'every journey has not run in Chrome on this commit',
      'every journey has not run in Safari on this commit'
    ]);
    expect(checkProblems(green().filter((r) => !r.name.includes('safari')))).toEqual([
      'every journey has not run in Safari on this commit'
    ]);
  });

  it('refuses a failed, cancelled, skipped or unfinished journey, and any other red check', () => {
    const runs = green();
    runs[4].conclusion = 'failure';
    runs[5].conclusion = 'cancelled';
    runs[6].conclusion = 'skipped';
    runs[7].status = 'in_progress';
    runs[7].conclusion = null;
    runs[2].conclusion = 'failure';
    expect(checkProblems(runs)).toEqual([
      'Lighthouse, installability, security headers, bundle size: failure',
      'Every journey / chrome, part 1: failure',
      'Every journey / chrome, part 2: cancelled',
      'Every journey / chrome, part 3: skipped',
      'Every journey / chrome, part 4 has not finished'
    ]);
  });

  it('counts a check that was run again by its latest attempt', () => {
    const runs = green();
    runs.push(run('Every journey / safari, part 2', 'failure'));
    expect(checkProblems(runs)).toEqual(['Every journey / safari, part 2: failure']);
    runs.push(run('Every journey / safari, part 2'));
    expect(checkProblems(runs)).toEqual([]);
  });

  it('never counts a publish to production of the commit, running or failed, as one of its checks', () => {
    const runs = green();
    runs.push(run(PROMOTE_JOB, null, 'in_progress'));
    expect(checkProblems(runs)).toEqual([]);
    runs.push(run(PROMOTE_JOB, 'failure'));
    expect(checkProblems(runs)).toEqual([]);
  });
});
