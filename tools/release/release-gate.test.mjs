import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fullJobProblems,
  fullRunPassed,
  basesProblems,
  repository,
  requestedReleaseProblems,
  stagingJobProblems,
  stagingProblems,
  stagingReviewProblems,
  upgradeBases
} from './release-gate.mjs';

const workflow = (name) => readFileSync(new URL('../../.github/workflows/' + name + '.yml', import.meta.url), 'utf8');

describe('staging before production', () => {
  const commit = 'a'.repeat(40);
  const pass = { commit, releaseId: 'r1', manifestKey: 'releases/manifest.1.json' };
  const serving = (manifestKey, releaseId = 'r2') => ({ releaseId, manifestKey });

  it('needs staging to have passed its check on this very commit, and to serve the release that passed', () => {
    expect(stagingProblems(pass, serving(pass.manifestKey), commit)).toEqual([]);
    expect(stagingProblems(null, serving(pass.manifestKey), commit)).toEqual([
      'staging has not passed a check since it last changed: run npm run deploy -- --staging first'
    ]);
    expect(stagingProblems({ ...pass, commit: 'b'.repeat(40) }, serving(pass.manifestKey), commit)).toEqual([
      'staging last passed its check on bbbbbbb, not aaaaaaa: deploy this commit to staging first'
    ]);
  });

  it('refuses when staging has since put another release live, as a Republish in its admin does', () => {
    expect(stagingProblems(pass, serving('releases/manifest.2.json'), commit)).toEqual([
      'staging serves release r2, not r1, which passed: deploy to staging again'
    ]);
  });

  it('publishes only the release the owner was asked to approve, not a newer one that passed meanwhile (0261)', () => {
    expect(requestedReleaseProblems(pass, 'r1')).toEqual([]);
    expect(requestedReleaseProblems(pass, 'r9')).toEqual([
      'the publish was asked for release r9, but the release that passed on staging is r1: ask again from staging'
    ]);
    // A deploy from the Mac asks for no particular release
    expect(requestedReleaseProblems(pass, undefined)).toEqual([]);
    expect(requestedReleaseProblems(pass, '')).toEqual([]);
  });
});
describe('the repository GitHub checks', () => {
  it('reads owner and name from an https or ssh remote', () => {
    expect(repository('https://github.com/jfbaro/fluent.git')).toBe('jfbaro/fluent');
    expect(repository('https://github.com/jfbaro/fluent')).toBe('jfbaro/fluent');
    expect(repository('git@github.com:jfbaro/fluent.git\n')).toBe('jfbaro/fluent');
    expect(() => repository('https://example.com/fluent.git')).toThrow('not a GitHub repository');
  });
});

describe('the update rehearsal starts from what production serves (0108)', () => {
  const bases = [{ generation: 3 }, { generation: 8 }];

  it('passes when production serves a listed generation, or nothing yet', () => {
    expect(basesProblems(bases, { generation: 8 })).toEqual([]);
    expect(basesProblems(bases, { generation: 0 })).toEqual([]);
    expect(basesProblems(bases, null)).toEqual([]);
  });

  it('refuses when production serves a generation the rehearsal never started from', () => {
    expect(basesProblems(bases, { generation: 9 })).toEqual([
      'production serves generation 9, which the update rehearsal does not start from: add it to ' +
        'tools/release/upgrade-bases.json with the commit it came from, merge, and let the rehearsal run on main'
    ]);
  });

  it('lists every base with a full commit, from the oldest generation up', () => {
    const listed = upgradeBases(new URL('../..', import.meta.url).pathname);
    expect(listed.length).toBeGreaterThan(0);
    for (const base of listed) expect(base.commit).toMatch(/^[0-9a-f]{40}$/);
    const generations = listed.map((base) => base.generation);
    expect(generations).toEqual([...new Set(generations)].sort((a, b) => a - b));
  });
});

it('requires a successful manual CI run on main for this very commit', () => {
  const run = {
    id: 42,
    run_attempt: 1,
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: 'a',
    status: 'completed',
    conclusion: 'success'
  };
  expect(fullRunPassed(run, 'a')).toBe(true);
  for (const change of [
    { run_attempt: 2 },
    { id: undefined },
    { event: 'pull_request' },
    { head_branch: 'other' },
    { head_sha: 'b' },
    { status: 'queued' },
    { conclusion: 'skipped' },
    { conclusion: 'failure' }
  ])
    expect(fullRunPassed({ ...run, ...change }, 'a')).toBe(false);
  expect(fullRunPassed(undefined, 'a')).toBe(false);
});

it('runs smoke on PRs and all release jobs only by manual dispatch', () => {
  const ci = workflow('ci');
  expect(ci).toContain('  workflow_dispatch:');
  expect(ci).not.toMatch(/  push:|inputs\.grep/);
  expect(ci).toContain("grep: '@smoke'");
  expect(ci).toContain("parts: '[1, 2, 3, 4]'");
  for (const job of ['updates', 'quality', 'every-journey']) {
    expect(ci.split('  ' + job + ':')[1].split('uses:')[0]).toContain("if: github.event_name == 'workflow_dispatch'");
  }
  for (const name of ['rehearsal', 'quality', 'browser']) {
    expect(workflow(name)).toContain('workflow_call:');
    expect(workflow(name)).not.toMatch(/^  (push|pull_request):/m);
  }
});

it('keeps the first phone’s trace and Worker log inside the uploaded workspace (R418)', () => {
  const run = readFileSync(new URL('./rehearse-upgrade.mjs', import.meta.url), 'utf8');
  const upload = workflow('rehearsal').split('uses: actions/upload-artifact')[1];
  expect(upload).not.toContain('runner.temp');
  for (const path of ['build/rehearsal-base', 'build/rehearsal-base.log']) {
    expect(upload.split('\n').map((line) => line.trim())).toContain(path);
    expect(run).toContain(`join(ROOT, '${path}')`);
  }
});

it('the local build command refuses remote publication before reading credentials (R225)', async () => {
  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(
    process.execPath,
    ['tools/release/publish.mjs', '--url', 'https://example.invalid', '--dry-run'],
    {
      encoding: 'utf8',
      env: { FLUENT_PUBLISH_TOKEN: 'invalid' }
    }
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('local Worker only');
});

function fullJobs() {
  const names = [
    'Format, types, unused code, unit tests, build',
    'Quality / Lighthouse, installability, security headers, bundle size',
    'Every promise proved',
    'Dependency licences',
    'Action cost budgets',
    'Full release summary',
    ...[
      'Dependency advisories and signatures',
      'Secrets in the whole history',
      'Code and workflow scan',
      'CodeQL',
      'OSV dependencies'
    ].map((n) => 'Full security / ' + n),
    ...['chrome', 'safari'].flatMap((b) => [
      ...[1, 2, 3, 4].map((i) => 'Every journey / ' + b + ', part ' + i),
      'Update rehearsal / ' + b + ' from generation 9'
    ])
  ];
  return names.map((name, id) => ({ name, id, status: 'completed', conclusion: 'success' }));
}

/** The jobs of a green Verify staging run, named as GitHub names them */
function stagingJobs() {
  const names = [
    'Public staging release / Release and headers',
    'Staging security / Authenticated headers',
    'Staging verified'
  ];
  const jobs = names.map((name, id) => ({ name, id, status: 'completed', conclusion: 'success' }));
  const steps = workflow('staging-security').split(/^      - /m);
  jobs[1].steps = steps
    .filter((step) => /^        id: (capture|zap|nuclei|reports|evidence)$/m.test(step))
    .map((step) => ({
      name: step.match(/^name: (.+)$/m)?.[1],
      status: 'completed',
      conclusion: 'success'
    }));
  return jobs;
}

it('production requires exactly one result of each staging job under the name GitHub reports (R430)', () => {
  const caller = workflow('verify-staging');
  const nameOf = (text, job) => text.split('\n  ' + job + ':\n')[1].match(/^    name: (.+)$/m)[1];
  const reported = [
    nameOf(caller, 'public') + ' / ' + nameOf(workflow('staging-public'), 'public'),
    nameOf(caller, 'staging') + ' / ' + nameOf(workflow('staging-security'), 'staging'),
    nameOf(caller, 'summary')
  ];
  expect(stagingJobs().map((job) => job.name)).toEqual(reported);
  expect(stagingJobProblems(stagingJobs())).toEqual([]);
  for (const [i, name] of reported.entries()) {
    const jobs = stagingJobs();
    expect(stagingJobProblems([...jobs, jobs[i]])).toContain(name + ' must pass once in Verify staging');
    jobs[i].name = name.split(' / ')[0] + ' renamed';
    expect(stagingJobProblems(jobs)).toContain(name + ' must pass once in Verify staging');
    for (const conclusion of ['skipped', 'neutral', 'cancelled', 'failure', null]) {
      const run = stagingJobs();
      run[i].conclusion = conclusion;
      expect(stagingJobProblems(run)).toContain(name + ' must pass once in Verify staging');
    }
  }
});

describe('the security check of what staging serves', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('counts only when it started after the last staging deploy passed, even with the same generation (0513)', async () => {
    const run = {
      id: 5,
      display_title: 'Verify staging generation 35',
      head_branch: 'main',
      event: 'workflow_dispatch',
      run_attempt: 1,
      status: 'completed',
      conclusion: 'success',
      created_at: '2026-12-22T12:00:00Z'
    };
    vi.stubEnv('GITHUB_TOKEN', 'test');
    vi.stubGlobal('fetch', async (url) =>
      Response.json(
        url.includes('/verify-staging.yml/runs?')
          ? { workflow_runs: [run] }
          : { total_count: stagingJobs().length, jobs: stagingJobs() }
      )
    );
    const problems = (pass) => stagingReviewProblems('jfbaro/fluent', 35, pass);
    expect(await problems({ at: Date.UTC(2026, 11, 22, 11, 50) })).toEqual([]);
    const refused = [
      'staging generation 35 has not passed its security check since the last deploy to staging: run npm run verify:staging first'
    ];
    // The same release again, with another Worker
    expect(await problems({ at: Date.UTC(2026, 11, 22, 12, 30) })).toEqual(refused);
    expect(await problems(null)).toEqual(refused);
  });
});

it('one Full attempt must contain every gate, both browsers and all bases', () => {
  const jobs = fullJobs();
  expect(fullJobProblems(jobs, [9])).toEqual([]);
  for (const job of jobs) {
    const rest = jobs.filter((other) => other !== job);
    expect(fullJobProblems(rest, [9]), job.name).not.toEqual([]);
    for (const conclusion of ['skipped', 'neutral', 'cancelled', 'failure'])
      expect(fullJobProblems([...rest, { ...job, conclusion }], [9]), job.name).not.toEqual([]);
  }
});

it('a green staging job with skipped security steps cannot authorise publication (R484)', () => {
  const jobs = stagingJobs();
  const staging = jobs.find((job) => job.name.startsWith('Staging security / '));
  const { steps } = staging;
  expect(stagingJobProblems(jobs)).toEqual([]);
  expect(steps).toHaveLength(5);
  // The job returned success when these three steps were skipped.
  staging.steps = steps.map((step) =>
    /ZAP|Nuclei|Upload/.test(step.name) ? { ...step, conclusion: 'skipped' } : step
  );
  expect(stagingJobProblems(jobs)).toHaveLength(3);
  for (const step of steps) {
    for (const replacement of [
      [],
      [step, step],
      [{ ...step, status: 'in_progress' }],
      ...['skipped', 'failure', 'cancelled', null].map((conclusion) => [{ ...step, conclusion }])
    ]) {
      staging.steps = steps.flatMap((original) => (original === step ? replacement : [original]));
      expect(stagingJobProblems(jobs), step.name).not.toEqual([]);
    }
  }
  delete staging.steps;
  expect(stagingJobProblems(jobs)).not.toEqual([]);
});
