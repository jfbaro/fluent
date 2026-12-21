import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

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

import { full } from './run-full.mjs';
import { summary } from './full-summary.mjs';

it('requires every group even when the rest pass', () => {
  const required = ['checks', 'every-journey', 'updates', 'quality', 'security', 'staging', 'licences', 'costs'];
  expect(workflow).toContain('needs: [' + required.join(', ') + ']');
  const jobs = Object.fromEntries(required.map((k) => [k, { result: 'success' }]));
  expect(summary(jobs, 'refs/heads/main', '1').passed).toBe(false);
  jobs.staging.outputs = { review: 'unconfigured' };
  expect(summary(jobs, 'refs/heads/main', '1')).toMatchObject({
    passed: false,
    text: expect.stringContaining('INCOMPLETE')
  });
  jobs.staging.outputs = { review: '9' };
  expect(summary(jobs, 'refs/heads/main', '1').text).toContain('Passed on staging generation 9');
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
  expect(await full(mock, () => 'c'.repeat(64))).toBe(answers.workflow);
  expect(calls.at(-1).slice(0, 4)).toEqual(['gh', 'run', 'watch', '42']);
  expect(calls.at(-1)).toContain('--exit-status');
  answers.view = answers.view.replace('abc', 'def');
  await expect(full(mock, () => 'c'.repeat(64))).rejects.toThrow(/does not match/);
  calls.length = 0;
  answers.status = ' M changed';
  await expect(full(mock, () => 'c'.repeat(64))).rejects.toThrow(/clean checkout/);
  expect(calls.some(([cmd]) => cmd === 'gh')).toBe(false);
});

it('a green job without authenticated staging evidence cannot approve Full (R423)', () => {
  const results = Object.fromEntries(
    workflow
      .match(/needs: \[(checks, [^\]]+)\]/)[1]
      .split(', ')
      .map((key) => [key, { result: 'success' }])
  );
  for (const review of ['unconfigured', '', '0', '1.2', 'missing', undefined]) {
    results.staging.outputs = { review };
    expect(summary(results, 'refs/heads/main', '1').passed).toBe(false);
  }
});

it('checks both staging profiles before Full and never dispatches with a stale session (R486)', async () => {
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
    full(run, () => {
      throw Error('Admin HTTP 401');
    })
  ).rejects.toThrow('Admin HTTP 401');
  expect(calls.some(([name]) => name === 'gh')).toBe(false);
  const sample = 'b'.repeat(64);
  expect(
    await full(run, (sha, workflow) => {
      expect(sha).toBe(responses['rev-parse']);
      expect(workflow).toBe('CI');
      return sample;
    })
  ).toBe(responses.workflow);
  expect(calls.find(([, command]) => command === 'workflow')).toContain('staging_sample=' + sample);
  calls.length = 0;
  await expect(
    full(run, async () => {
      responses.branch = 'other';
      return sample;
    })
  ).rejects.toThrow(/clean checkout/);
  expect(calls.some(([name]) => name === 'gh')).toBe(false);
});
