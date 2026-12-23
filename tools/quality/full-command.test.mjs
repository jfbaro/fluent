/** What Full requires, and how the three main runs start from the Mac (0206, 0486, 0513) */
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
it('calls each local workflow with the self-repository prefix (R224)', () => {
  const calls = workflow.split('\n').filter((line) => line.includes('uses:') && line.includes('.github/workflows/'));
  expect(calls.length).toBeGreaterThanOrEqual(4);
  for (const line of calls) {
    const path = /^uses: \$\/(\.github\/workflows\/[\w-]+\.yml)$/.exec(line.trim());
    expect(path, line).not.toBeNull();
    expect(readFileSync(path[1], 'utf8')).toContain('workflow_call:');
  }
});

import { start } from './run-full.mjs';
import { summary } from './full-summary.mjs';

it('requires every group even when the rest pass', () => {
  const required = ['checks', 'every-journey', 'promises', 'updates', 'quality', 'security', 'licences', 'costs'];
  expect(workflow).toContain('needs: [' + required.join(', ') + ']');
  const jobs = Object.fromEntries(required.map((k) => [k, { result: 'success' }]));
  expect(summary(jobs, 'refs/heads/main', '1').passed).toBe(true);
  expect(summary(jobs, 'refs/heads/main', '2').passed).toBe(false);
  expect(summary(jobs, 'refs/heads/pr', '1').passed).toBe(false);
  for (const key of required)
    for (const result of ['failure', 'skipped', 'cancelled', undefined])
      expect(summary({ ...jobs, [key]: { result } }, 'refs/heads/main', '1').passed).toBe(false);
});
it('follows its own run and refuses a moved or dirty checkout without deploying', async () => {
  const calls = [];
  const answers = {
    'rev-parse': 'abc',
    branch: 'main',
    status: '',
    'ls-remote': 'abc refs/heads/main',
    remote: 'https://github.com/jfbaro/fluent.git',
    workflow: 'https://github.com/jfbaro/fluent/actions/runs/42',
    view: JSON.stringify({ headSha: 'abc', headBranch: 'main', event: 'workflow_dispatch' })
  };
  function mock(program, args) {
    calls.push([program, ...args]);
    return answers[args[0] === 'run' ? args[1] : args[0]];
  }
  // Full needs no site and no account, so nothing asks for the staging profiles (0513)
  const accounts = vi.fn();
  expect(await start('full', mock, accounts)).toBe(answers.workflow);
  expect(accounts).not.toHaveBeenCalled();
  expect(calls.find(([, command]) => command === 'workflow')).toEqual([
    'gh',
    'workflow',
    'run',
    'ci.yml',
    '--ref',
    'main',
    '--repo',
    'jfbaro/fluent'
  ]);
  expect(calls.at(-1).slice(0, 4)).toEqual(['gh', 'run', 'watch', '42']);
  expect(calls.at(-1)).toContain('--exit-status');
  answers.view = answers.view.replace('abc', 'def');
  await expect(start('full', mock)).rejects.toThrow(/does not match/);
  calls.length = 0;
  answers.status = ' M changed';
  await expect(start('full', mock)).rejects.toThrow(/clean checkout/);
  expect(calls.some(([cmd]) => cmd === 'gh')).toBe(false);
});

it('waits for GitHub to show a run it has just started, and gives up with its own words', async () => {
  let missing = 2;
  const run = (program, [command, action]) => {
    if (action === 'view' && missing-- > 0) throw Error('HTTP 404: Not Found');
    if (action === 'view') return JSON.stringify({ headSha: 'abc', headBranch: 'main', event: 'workflow_dispatch' });
    return {
      'rev-parse': 'abc',
      branch: 'main',
      status: '',
      'ls-remote': 'abc refs/heads/main',
      remote: 'https://github.com/jfbaro/fluent.git',
      workflow: 'https://github.com/jfbaro/fluent/actions/runs/42'
    }[command];
  };
  const wait = vi.fn();
  expect(await start('full', run, undefined, wait)).toMatch(/runs\/42$/);
  expect(wait).toHaveBeenCalledTimes(2);
  missing = Infinity;
  await expect(start('full', run, undefined, wait)).rejects.toThrow('HTTP 404');
});

it.each([
  ['staging', 'Verify staging', 'verify-staging.yml'],
  ['weekly', 'Weekly security', 'weekly-security.yml']
])(
  'checks both staging profiles before the %s run and never dispatches with a stale session (R486)',
  async (kind, label, file) => {
    const calls = [];
    const responses = {
      'rev-parse': 'a'.repeat(40),
      branch: 'main',
      status: '',
      'ls-remote': 'a'.repeat(40) + ' refs/heads/main',
      remote: 'https://github.com/jfbaro/fluent.git',
      workflow: 'https://github.com/jfbaro/fluent/actions/runs/84',
      view: JSON.stringify({ headSha: 'a'.repeat(40), headBranch: 'main', event: 'workflow_dispatch' })
    };
    const run = (name, args) => {
      calls.push([name, ...args]);
      return responses[args[0] === 'run' ? args[1] : args[0]];
    };
    await expect(
      start(kind, run, () => {
        throw Error('Admin HTTP 401');
      })
    ).rejects.toThrow('Admin HTTP 401');
    expect(calls.some(([name]) => name === 'gh')).toBe(false);
    const sample = 'b'.repeat(64);
    expect(
      await start(kind, run, (sha, workflow) => {
        expect(sha).toBe(responses['rev-parse']);
        expect(workflow).toBe(label);
        return { id: sample, generation: '35' };
      })
    ).toBe(responses.workflow);
    const dispatch = calls.find(([, command]) => command === 'workflow');
    expect(dispatch).toContain(file);
    expect(dispatch).toContain('staging_sample=' + sample);
    // The run is named after the generation both accounts saw, which production's gate reads
    expect(dispatch.includes('generation=35')).toBe(kind === 'staging');
    for (const evidence of [undefined, { id: 'short', generation: '35' }, { id: sample, generation: '0' }])
      await expect(start(kind, run, async () => evidence)).rejects.toThrow(/Missing staging evidence/);
    calls.length = 0;
    await expect(
      start(kind, run, async () => {
        responses.branch = 'other';
        return { id: sample, generation: '35' };
      })
    ).rejects.toThrow(/clean checkout/);
    expect(calls.some(([name]) => name === 'gh')).toBe(false);
  }
);
