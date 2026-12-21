/** Model a complete weekly review, unavailable evidence and an unreachable alert channel without live credentials. */
import { expect, it, vi } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { notifyOwner } from './security-alert.mjs';
import { review } from './security-review.mjs';

const trusted = {
  GITHUB_REPOSITORY: 'jfbaro/fluent',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'schedule',
  GITHUB_RUN_ID: '452'
};
const jobs = () => ({
  security: { result: 'success', outputs: { extended: 'true' } },
  contracts: { result: 'success' },
  public: { result: 'success', outputs: { generation: '8', release: 'a'.repeat(16) } },
  staging: { result: 'success', outputs: { review: '8' } }
});

it('requires all four groups and matching public and authenticated generations', () => {
  expect(review(jobs())).toMatchObject({ passed: true, text: expect.stringContaining('PASSED') });
  for (const key of Object.keys(jobs())) {
    for (const result of ['skipped', 'cancelled', 'failure', undefined]) {
      const run = jobs();
      run[key].result = result;
      expect(review(run).passed).toBe(false);
    }
    const run = jobs();
    delete run[key];
    expect(review(run).passed).toBe(false);
  }
  for (const [group, key, value] of [
    ['public', 'release', 'secret'],
    ['public', 'generation', '09'],
    ['security', 'extended', 'false'],
    ['staging', 'review', '9'],
    ['staging', 'review', 'unconfigured'],
    ['staging', 'review', 'secret']
  ]) {
    const run = jobs();
    run[group].outputs[key] = value;
    const result = review(run);
    expect(result.passed).toBe(false);
    expect(result.text).toContain('INCOMPLETE');
    expect(result.text).not.toContain('secret');
  }
});

it('the scheduled review has no write permission, inherited secrets or publishing job', () => {
  const workflow = readFileSync('.github/workflows/weekly-security.yml', 'utf8');
  expect(workflow).toContain("cron: '17 6 * * 1'");
  expect(workflow).toContain('needs: [security, contracts, public, staging]');
  expect(workflow).toContain('uses: $/.github/workflows/staging-security.yml');
  expect(workflow).toContain('uses: $/.github/workflows/security.yml');
  expect(workflow).not.toMatch(/: write|secrets: inherit|deploy|pull_request/);
  const outsideStaging = workflow.replace(/\n  staging:\n[\s\S]*?\n  summary:/, '\n  summary:');
  expect(outsideStaging).not.toMatch(/STAGING_.*SESSION|SCAN_HEADER_SECRET/);
  expect(workflow).toContain("always() && steps.report.outcome != 'success'");
  expect(outsideStaging.split('  summary:')[0]).not.toContain('secrets.');
  expect(readFileSync('.github/workflows/security.yml', 'utf8')).not.toMatch(/^  schedule:/m);
});

it.each([
  ['schedule', 'Weekly security', 1, 'INCOMPLETE'],
  ['workflow_dispatch', 'Weekly security', 1, 'INCOMPLETE'],
  ['workflow_dispatch', 'CI', 1, 'INCOMPLETE'],
  ['schedule', 'CI', 1, 'INCOMPLETE']
])('records missing credentials for %s in %s', (event, workflow, status, message) => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-staging-check-'));
  try {
    const env = {
      ...trusted,
      GITHUB_EVENT_NAME: event,
      GITHUB_WORKFLOW: workflow,
      RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, 'outputs'),
      GITHUB_STEP_SUMMARY: join(dir, 'summary')
    };
    const result = spawnSync(process.execPath, ['tools/quality/staging/capture.mjs'], { env, encoding: 'utf8' });
    expect(result.status).toBe(status);
    expect(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8')).toContain(message);
    expect(readFileSync(env.GITHUB_OUTPUT, 'utf8')).toContain('review=unconfigured');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('uses only the fixed run link, refuses untrusted triggers and never logs Telegram secrets', async () => {
  const env = { ...trusted, TELEGRAM_BOT_TOKEN: 'fake-bot', TELEGRAM_CHAT_ID: '7', RESULTS: 'private' };
  const send = vi.fn(async () => Response.json({ ok: true }));
  for (const invalid of [
    { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_REF: 'refs/heads/other' },
    { GITHUB_REPOSITORY: 'other/repo' },
    { GITHUB_RUN_ID: '12/x' },
    { TELEGRAM_CHAT_ID: '' }
  ])
    await expect(notifyOwner({ ...env, ...invalid }, send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await notifyOwner(env, send);
  expect(send).toHaveBeenCalledTimes(1);
  const [, request] = send.mock.calls[0];
  expect(request.redirect).toBe('error');
  const body = JSON.parse(request.body);
  expect(body.text).toContain('https://github.com/jfbaro/fluent/actions/runs/452');
  expect(body.text).not.toMatch(/private|fake-bot/);
  expect(body.link_preview_options.is_disabled).toBe(true);
  for (const fail of [
    async () => Response.json({ ok: false }),
    async () => new Response('private', { status: 400 }),
    async () => {
      throw Error('fake-bot');
    }
  ])
    await expect(notifyOwner(env, fail)).rejects.toThrow(/^Could not deliver the outside alert\.$/);
});
