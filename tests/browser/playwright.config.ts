/**
 * Browser tests for every scenario in docs/product/requirements.md, in Chrome and Safari (WebKit) on a
 * phone-sized screen, against a local Worker. `npm run test:browser` starts `npm run dev` when nothing is
 * running on BASE yet; tests run one at a time because they share that Worker and its database.
 * fullyParallel only lets CI split a file between parts (--shard), each part with its own Worker; with one
 * worker the tests of a part still run one after another, in order. The Worker is built from the fixed catalog in
 * tests/fixtures (0512); `npm run test:catalog` runs the tests tagged @catalog on the published one.
 *
 *   npm run test:browser                         both browsers
 *   npm run test:browser -- --project=safari     one browser
 *   npm run test:smoke                           only the journeys tagged @smoke, as on a pull request
 *   npm run test:browser -- --grep @C-STUDY-01   the journeys that prove one promise (docs/product/contract.md)
 *   npx playwright show-report build/test-report the HTML report, with a trace of every failure
 */
import { defineConfig, devices } from '@playwright/test';
import { BASE, LOG, PHONE, ROOT, chromiumLaunchOptions } from '../support/fluent.ts';

export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 1,
  retries: 0,
  failOnFlakyTests: true,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: `${ROOT}/build/test-report` }],
    // Full reads which promises of docs/product/contract.md passed from here (0514)
    ['json', { outputFile: `${ROOT}/build/journeys.json` }]
  ],
  outputDir: `${ROOT}/build/test-results`,
  use: {
    baseURL: BASE,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-US',
    timezoneId: 'America/Sao_Paulo'
  },
  projects: [
    {
      name: 'chrome',
      use: { ...devices['Pixel 7'], ...PHONE, browserName: 'chromium', launchOptions: chromiumLaunchOptions() }
    },
    {
      name: 'safari',
      use: { ...devices['iPhone 15'], locale: 'en-US' }
    }
  ],
  webServer: {
    command: `mkdir -p build && node tools/release/dev.mjs --owner owner@example.com --audio-fixtures --catalog-fixture > "${LOG}" 2>&1`,
    cwd: ROOT,
    // The API can answer before the first local release exists. The learner page returns 503 until then (0218).
    url: BASE,
    reuseExistingServer: true,
    // Plain log lines: the tests read sign-in codes and requests from this output
    env: { NO_COLOR: '1', FORCE_COLOR: '0' },
    timeout: 300_000
  }
});
