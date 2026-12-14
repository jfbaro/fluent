/**
 * The candidate half of the update rehearsal (decision 0108), against a Worker built from this commit that shares
 * its database and objects with the base release's Worker. Run it only through tools/release/rehearse-upgrade.mjs,
 * which installs the base release on the phone first:
 *
 *   node tools/release/rehearse-upgrade.mjs --from <commit of a live release> --project chrome
 */
import { defineConfig } from '@playwright/test';
import { BASE, LOG, ROOT, chromiumLaunchOptions } from '../support/fluent.ts';

export default defineConfig({
  testDir: '.',
  testMatch: 'rehearsal.spec.ts',
  timeout: 600_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: `${ROOT}/build/rehearsal-report` }]],
  outputDir: `${ROOT}/build/rehearsal-results`,
  use: { baseURL: BASE, trace: 'retain-on-failure', locale: 'en-US', timezoneId: 'America/Sao_Paulo' },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', launchOptions: chromiumLaunchOptions() } },
    { name: 'safari', use: { browserName: 'webkit' } }
  ],
  webServer: {
    command: `mkdir -p build && node tools/release/dev.mjs --owner owner@example.com --audio-fixtures > "${LOG}" 2>&1`,
    cwd: ROOT,
    url: `${BASE}/api/v1/auth/options`,
    reuseExistingServer: false,
    env: { NO_COLOR: '1', FORCE_COLOR: '0' },
    timeout: 300_000
  }
});
