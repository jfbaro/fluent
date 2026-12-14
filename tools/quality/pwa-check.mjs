#!/usr/bin/env node
/**
 * pwa-check (decision 0091), pinned in package.json, against a running Worker: the install manifest, its icons and
 * screenshots, the viewport, the iPhone launch images and the service worker. Any failure fails, and so does any
 * warning not listed below; each listed one was read and is left alone for the reason beside it. A new warning in a
 * new version of the tool fails until it is understood.
 *
 *   npm run check:pwa                         (local Worker running: npm run dev)
 *   npm run check:pwa -- https://example.org  (another site)
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const site = process.argv[2] ?? process.env.BASE ?? 'http://127.0.0.1:8787';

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
  'service-worker.registration.dynamic-unresolved': 'the worker is /sw.js, which the tool inspects anyway',
  'service-worker.activate.clients-claim':
    'the worker takes over at once by design (decision 0055); a new release still starts only at a navigation'
};

const cli = fileURLToPath(new URL('../bin/pwa-check.js', import.meta.resolve('@pwa-today/pwa-check')));
const ignore = Object.keys(UNDERSTOOD).flatMap((code) => ['--ignore-warn', code]);
const run = spawnSync(process.execPath, [cli, 'check', '--fail-on-warn', '--issues-only', ...ignore, `${site}/`], {
  stdio: 'inherit'
});
process.exit(run.status ?? 1);
