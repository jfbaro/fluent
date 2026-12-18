import { describe, expect, it } from 'vitest';
import { checkProblems, PROMOTE_JOB, rehearsalJob } from './release-checks.ts';

let id = 0;
const run = (name: string, conclusion: string | null = 'success', status = 'completed') => ({
  id: ++id,
  name,
  status,
  conclusion
});
const journeys = (conclusion = 'success') =>
  ['chrome', 'safari'].flatMap((b) => [1, 2, 3, 4].map((n) => run(`Every journey / ${b}, part ${n}`, conclusion)));
const rehearsals = (conclusion = 'success', generations = [3, 8]) =>
  (['chrome', 'safari'] as const).flatMap((b) => generations.map((g) => run(rehearsalJob(b, g), conclusion)));
const green = () => [
  run('Format, types, unused code, unit tests, build'),
  run('Smoke journeys', 'skipped'),
  run('Lighthouse, installability, security headers, bundle size'),
  run('Secrets in the whole history'),
  ...journeys(),
  ...rehearsals(),
  run('Full release summary')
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
      'every journey has not run in Safari on this commit',
      'the update rehearsal has not run in Safari on this commit'
    ]);
  });

  it('refuses a commit the update rehearsal has not taken a phone of every live generation to (0108)', () => {
    expect(checkProblems(green().filter((r) => !r.name.startsWith('Update rehearsal')))).toEqual([
      'the update rehearsal has not run in Chrome on this commit',
      'the update rehearsal has not run in Safari on this commit'
    ]);
    expect(checkProblems(green(), [3, 8])).toEqual([]);
    expect(checkProblems(green(), [3, 8, 9])).toEqual([
      'the update rehearsal has not started from generation 9 in Chrome',
      'the update rehearsal has not started from generation 9 in Safari'
    ]);
    const runs = green();
    runs.push(run(rehearsalJob('safari', 3), 'skipped'));
    expect(checkProblems(runs, [3, 8])).toEqual(['Update rehearsal / safari from generation 3: skipped']);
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

it('a partial browser run cannot authorise a deploy (R206)', () => {
  for (const browser of ['chrome', 'safari'])
    for (const n of [1, 2, 3, 4]) {
      const part = 'Every journey / ' + browser + ', part ' + n;
      expect(checkProblems(green().filter((r) => r.name !== part))).toContain(part + ' is missing');
    }
});
