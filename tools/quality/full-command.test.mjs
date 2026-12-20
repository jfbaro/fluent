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
it('follows its own run and refuses a moved or dirty checkout without deploying', () => {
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
  expect(full(mock)).toBe(answers.workflow);
  expect(calls.at(-1).slice(0, 4)).toEqual(['gh', 'run', 'watch', '42']);
  expect(calls.at(-1)).toContain('--exit-status');
  answers.view = answers.view.replace('abc', 'def');
  expect(() => full(mock)).toThrow(/does not match/);
  calls.length = 0;
  answers.status = ' M changed';
  expect(() => full(mock)).toThrow(/clean checkout/);
  expect(calls.some(([cmd]) => cmd === 'gh')).toBe(false);
});

it('a green job without authenticated staging evidence cannot approve Full (R420)', () => {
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
