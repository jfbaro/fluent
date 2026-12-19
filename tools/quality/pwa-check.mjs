#!/usr/bin/env node
/**
 * pwa-check (decisions 0091 and 0309), pinned in package.json, against a running Worker: the install manifest, its icons and
 * screenshots, the viewport, the iPhone launch images and the service worker. Any failure fails, and so does any
 * warning not listed below; each listed one was read and is left alone for the reason beside it. A new warning in a
 * new version of the tool fails until it is understood.
 *
 *   npm run check:pwa                         (local Worker running: npm run dev)
 *   npm run check:pwa -- https://example.org  (another site)
 */
import { checkPwa, shouldFailResults, summarizeResults } from '@pwa-today/pwa-check';
import { chromium, devices } from '@playwright/test';
import { BASE, chromiumLaunchOptions, PHONE } from '../../tests/support/fluent.ts';
import { fileURLToPath } from 'node:url';

/** Warnings read and left alone, each with its reason */
const UNDERSTOOD = {
  'manifest.icons.recommended-sizes':
    'Android installs from the 192 and 512 px icons and iOS from the apple-touch-icon; larger ones would go unread',
  'manifest.icons.maskable': 'Android scales the 512 px maskable icon to every size it masks',
  'manifest.screenshots.wide': 'Fluent is made for phones; a computer gets a note to open it on one',
  'manifest.shortcuts.missing': 'Fluent opens on the card, and the tab bar reaches every section in one tap',
  'manifest.share-target.missing': 'Fluent takes nothing from other apps',
  'manifest.file-handlers.missing': 'Fluent opens no files; a backup is restored from Settings',
  'manifest.handle-links.missing': 'links to Fluent are left to each platform, as every other site',
  'ios.startup-images.landscape': 'Fluent is portrait only (orientation in the install manifest)',
  'service-worker.activate.clients-claim':
    'the worker takes over at once by design (decision 0055); a new release still starts only at a navigation'
};

// The static checker follows script tags but not imports. Require independent proof even when
// it recognises the registration, so a file left behind by a broken build can never pass (0309).
export function pwaPasses(results, site, worker) {
  const script = new URL('/sw.js', site).href;
  if (worker?.controller !== script || worker.active !== script || worker.scope !== new URL('/', site).href)
    return false;
  return !shouldFailResults(results, {
    failOnWarn: true,
    ignoreWarnCodes: [
      ...Object.keys(UNDERSTOOD),
      'service-worker.registration.dynamic-unresolved',
      'service-worker.registration.conventional-only'
    ]
  });
}

async function readWorker(site) {
  const browser = await chromium.launch(chromiumLaunchOptions());
  try {
    const page = await browser.newPage({ ...devices['Pixel 7'], ...PHONE });
    await page.goto(site);
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 });
    return await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return {
        controller: navigator.serviceWorker.controller?.scriptURL,
        active: registration?.active?.scriptURL,
        scope: registration?.scope
      };
    });
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = process.argv[2] ?? BASE;
  const results = await checkPwa(site);
  for (const issue of results) {
    if (issue.status !== 'pass') console.log(issue.status, issue.code, issue.message, issue.fix);
  }
  console.log('PWA check', summarizeResults(results));
  const worker = await readWorker(site);
  console.log('Chromium registration', worker);
  if (!pwaPasses(results, site, worker)) {
    console.error('Check for failures, unexpected warnings or a worker other than /sw.js controlling the root.');
    process.exitCode = 1;
  }
}
