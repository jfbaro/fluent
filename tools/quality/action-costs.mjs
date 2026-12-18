import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import {
  PHONE,
  chromiumLaunchOptions,
  quietPrompts,
  signIn,
  openTab,
  putTipsAway,
  offlineReady,
  heroText
} from '../../tests/support/fluent.ts';
import { openSession } from '../../worker/src/auth.ts';
import { releaseClips } from '../release/clips.mjs';
import { fixtureEnv } from '../audio/audio-folders.mjs';
import { withWorker } from './support/cost-worker.mjs';
import { metrics, excesses } from './support/action-meter.mjs';

async function journeys(browser, { origin, measure, DB, env, workerRequests }) {
  const context = await browser.newContext({ ...PHONE, baseURL: origin, locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await quietPrompts(context);
  await context.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true })
  );
  try {
    const code = () => DB.prepare("SELECT relay_code FROM otp_challenges WHERE user_id='phone1'").first('relay_code');
    await measure('first sign-in and offline install', async () => {
      // Include the first background upload here. Otherwise it can land in any later action.
      const usage = page.waitForResponse(
        (res) => new URL(res.url()).pathname === '/api/v1/usage' && res.request().method() === 'POST'
      );
      await signIn(page, 'phone1@example.com', code, { origin });
      await offlineReady(page);
      await putTipsAway(page);
      expect((await usage).status()).toBe(200);
      // Registration and its background update check both belong to launch.
      await expect.poll(workerRequests, { timeout: 15000 }).toBeGreaterThanOrEqual(2);
    });
    await measure('study and save', async () => {
      const term = await heroText(page);
      await page.keyboard.press('Space');
      await page.keyboard.press('2');
      await expect(page.locator('article.card .hero')).not.toHaveText(term);
      await openTab(page, 'Settings');
      await page.locator('.account').click();
      await page.getByRole('button', { name: 'Save now' }).click();
      await expect(page.locator('.toast')).toContainText('Your progress is saved in your account.');
    });
    await measure('return and check for an update', async () => {
      await page.goto('/');
      await expect(page.locator('article.card')).toBeVisible();
      await page.goto('/settings/about');
      await page.getByRole('button', { name: 'Check for updates' }).click();
      await expect(page.locator('.toast')).toBeVisible();
    });
    for (const name of ['Library', 'Progress', 'Listen', 'Settings', 'Study']) {
      await measure('open ' + name, () => openTab(page, name));
    }
    const clip = releaseClips(process.cwd(), fixtureEnv(process.cwd()))[0];
    for (const [label, headers, status] of [
      ['play audio', {}, 200],
      ['seek audio', { Range: 'bytes=0-20' }, 206]
    ]) {
      await measure(label, async () => {
        const response = await context.request.get('/' + clip.key, { headers });
        expect(response.status()).toBe(status);
      });
    }
    await measure('offline relaunch and study', async () => {
      await context.setOffline(true);
      await page.reload();
      await expect(page.locator('article.card')).toBeVisible();
      const term = await heroText(page);
      await page.keyboard.press('2');
      await expect(page.locator('article.card .hero')).not.toHaveText(term);
    });
    await measure('reconnect and sync', async () => {
      const saved = page.waitForResponse((res) => res.url().endsWith('/api/v1/progress/sync'));
      await context.setOffline(false);
      await page.goto('/settings/account');
      await page.getByRole('button', { name: 'Save now' }).click();
      expect((await saved).status()).toBe(200);
      await expect(page.locator('.toast')).toContainText('Your progress is saved in your account.');
    });
    await measure('backup and restore file', async () => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Save to file' }).click()
      ]);
      await page.setInputFiles('input[type=file]', await download.path());
      await page.locator('dialog[open]').getByRole('button', { name: 'Restore' }).click();
      await expect(page.locator('.toast')).toContainText('Backup restored.');
    });
  } finally {
    await context.close();
  }
  const session = await openSession({ ...env, DB }, 'phone1000', Date.now(), 'google');
  for (const name of [
    'overview',
    'users',
    'submissions',
    'security',
    'publications',
    'usage',
    'health',
    'invitations'
  ]) {
    await measure('admin ' + name, async () => {
      const res = await fetch(origin + '/api/v1/admin/' + name, { headers: { cookie: session.split(';')[0] } });
      if (!res.ok) throw Error('Admin ' + name + ' returned ' + res.status);
      await res.json();
    });
  }
}

// Keep the workload identical on a developer Mac with recordings and on a new runner.
execFileSync('npm', ['run', 'build'], { env: { ...process.env, ...fixtureEnv(process.cwd()) }, stdio: 'inherit' });
const browser = await chromium.launch(chromiumLaunchOptions());
const samples = [];
try {
  for (let i = 0; i < 3; i++) samples.push(await withWorker((state) => journeys(browser, state)));
} finally {
  await browser.close();
}
const rows = {};
for (const name of Object.keys(samples[0])) {
  rows[name] = {};
  for (const key of metrics) {
    const values = samples.map((s) => s[name][key]).sort((a, b) => a - b);
    rows[name][key] = key === 'cpuMs' ? Math.ceil(values[1]) : values.at(-1);
  }
}
if (!rows['first sign-in and offline install']?.requests) throw Error('Missing Worker request count');
mkdirSync('build/quality', { recursive: true });
writeFileSync('build/quality/action-costs.json', JSON.stringify({ rows, samples }, null, 2) + '\n');
console.table(rows);
const problems = excesses(JSON.parse(readFileSync(new URL('./action-budgets.json', import.meta.url), 'utf8')), rows);
if (problems.length) throw Error(problems.join('\n'));
