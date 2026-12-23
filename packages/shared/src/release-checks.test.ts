import { describe, expect, it } from 'vitest';
import { checkProblems, PROMOTE_JOB, rehearsalJob, stagingVerified } from './release-checks.ts';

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
    runs[4]!.conclusion = 'failure';
    runs[5]!.conclusion = 'cancelled';
    runs[6]!.conclusion = 'skipped';
    runs[7]!.status = 'in_progress';
    runs[7]!.conclusion = null;
    runs[2]!.conclusion = 'failure';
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

  it('never counts a check of the release staging serves as one of the commit (0513)', () => {
    for (const name of [
      'Staging security / Authenticated headers',
      'Public staging release / Release and headers',
      'Staging verified',
      'Weekly security summary'
    ]) {
      expect(checkProblems([...green(), run(name, 'failure')]), name).toEqual([]);
      expect(checkProblems([...green(), run(name, null, 'in_progress')]), name).toEqual([]);
    }
    expect(checkProblems([...green(), run('Staging settings', 'failure')])).toEqual(['Staging settings: failure']);
  });
});

describe('the security check of the release staging serves (0513)', () => {
  const verified = {
    id: 5,
    display_title: 'Verify staging generation 35',
    head_branch: 'main',
    event: 'workflow_dispatch',
    run_attempt: 1,
    status: 'completed',
    conclusion: 'success',
    created_at: '2026-12-22T12:00:00Z'
  };
  /** When staging recorded that its last deploy passed the outside check */
  const passedAt = Date.UTC(2026, 11, 22, 11, 50);

  it('finds the run that names exactly this generation', () => {
    const other = { ...verified, id: 6, display_title: 'Verify staging generation 36' };
    expect(stagingVerified([other, verified], 35, passedAt)?.id).toBe(5);
    expect(stagingVerified([verified], 3, passedAt)).toBeUndefined();
    expect(stagingVerified([], 35, passedAt)).toBeUndefined();
  });

  it('refuses a run from before the last staging deploy, which keeps the generation when only the Worker changed (R509)', () => {
    const deployedAgain = Date.UTC(2026, 11, 22, 12, 30);
    expect(stagingVerified([verified], 35, deployedAgain)).toBeUndefined();
    const after = { ...verified, id: 7, created_at: '2026-12-22T12:31:00Z' };
    expect(stagingVerified([after, verified], 35, deployedAgain)?.id).toBe(7);
    // Without a pass, or without a time GitHub gave, nothing counts
    expect(stagingVerified([verified], 35, undefined)).toBeUndefined();
    expect(stagingVerified([{ ...verified, created_at: '' }], 35, passedAt)).toBeUndefined();
  });

  it('takes only a first attempt, started by hand on main, that finished green', () => {
    for (const change of [
      { head_branch: 'other' },
      { event: 'schedule' },
      { run_attempt: 2 },
      { status: 'in_progress' },
      { conclusion: 'failure' },
      { conclusion: null }
    ])
      expect(stagingVerified([{ ...verified, ...change }], 35, passedAt)).toBeUndefined();
  });
});

it('a partial browser run cannot authorise a deploy (R206)', () => {
  for (const browser of ['chrome', 'safari'])
    for (const n of [1, 2, 3, 4]) {
      const part = 'Every journey / ' + browser + ', part ' + n;
      expect(checkProblems(green().filter((r) => r.name !== part))).toContain(part + ' is missing');
    }
});
