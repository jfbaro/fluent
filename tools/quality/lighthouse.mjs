#!/usr/bin/env node
/**
 * Lighthouse on a phone (Lighthouse's mobile emulation and simulated slow 4G) for the learner's screens and the
 * admin sign-in, plus Chrome's own installability check for both web app manifests. Runs against a local Worker
 * started by `npm run dev`. Fails when a score or a metric is worse than its budget in tools/quality/budgets.json.
 *
 *   BASE=http://127.0.0.1:8787 node tools/quality/lighthouse.mjs
 *
 * Budgets: scores are the minimum out of 100; metrics are the maximum, with Google's "good" Core Web Vitals
 * thresholds (LCP 2.5 s, CLS 0.1) and TBT 500 ms standing in for interaction delay, which a lab run cannot measure. Each page runs three
 * times (LIGHTHOUSE_RUNS) and the run with the median performance score is the one judged and kept.
 * "default" applies to every page; a page's own entry overrides it. The admin sign-in checks who is signed in
 * (a 401 in the console, best practices 96) and has no meta description (SEO 88): both by design.
 *
 * Signed-out screens load cold, with an empty cache. Signed-in screens load the way a learner opens the app: with
 * the service worker and its cache in place. Reports go to build/quality/lighthouse/.
 */
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import lighthouse, { desktopConfig } from 'lighthouse';
import { measureInstalled } from './lighthouse-samples.mjs';
import { BASE, PHONE, ROOT, fakeHumanCheck, signIn, uniqueEmail } from '../../tests/support/fluent.ts';

const PORT = 9333;
const RUNS = Number(process.env.LIGHTHOUSE_RUNS ?? 3);
const OUT = join(ROOT, 'build/quality/lighthouse');
const budgets = JSON.parse(readFileSync(join(ROOT, 'tools/quality/budgets.json'), 'utf8')).lighthouse;
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const METRICS = {
  'first-contentful-paint': 'FCP ms',
  'largest-contentful-paint': 'LCP ms',
  'total-blocking-time': 'TBT ms',
  'cumulative-layout-shift': 'CLS',
  'speed-index': 'SI ms'
};

/** Pages in the order they run: signed out first, because signing in leaves the origin signed in */
const PAGES = [
  { name: 'learner sign-in', path: '/sign-in', signedIn: false },
  { name: 'admin sign-in', path: '/admin/', signedIn: false, desktop: true },
  { name: 'study', path: '/', signedIn: true },
  { name: 'library', path: '/library', signedIn: true },
  { name: 'progress', path: '/progress', signedIn: true },
  { name: 'settings', path: '/settings', signedIn: true }
];

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'fluent-lh-'));
async function open(dir) {
  const browser = await chromium.launchPersistentContext(dir, {
    // Signing in happens on a phone, as a learner would (a computer gets the "made for phones" note first)
    ...PHONE,
    args: [`--remote-debugging-port=${PORT}`],
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
  });
  await fakeHumanCheck(browser);
  return browser;
}
const context = await open(profile);

const failures = [];
const rows = [];

// ---------- Installability: what Chrome checks before it offers to install ----------

async function installability(path) {
  const page = await context.newPage();
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  const { errors: manifestErrors } = await cdp.send('Page.getAppManifest');
  const problems = [
    ...installabilityErrors.map(
      (e) =>
        `${e.errorId}${e.errorArguments.length ? ` (${e.errorArguments.map((a) => `${a.name}=${a.value}`).join(', ')})` : ''}`
    ),
    ...manifestErrors.filter((e) => e.critical).map((e) => e.message)
  ];
  await page.close();
  if (problems.length) failures.push(`${path} is not installable: ${problems.join('; ')}`);
  return problems.length ? `not installable: ${problems.join('; ')}` : 'installable';
}

// ---------- Lighthouse ----------

async function audit({ name, path, signedIn, desktop }) {
  const flags = {
    port: PORT,
    output: 'html',
    logLevel: 'error',
    onlyCategories: CATEGORIES,
    // Search engines are kept out on purpose (the learner page says noindex, decision 0047), so SEO scores the rest
    skipAudits: ['is-crawlable'],
    // A signed-in learner opens the app with its service worker and cache in place; resetting would sign out
    disableStorageReset: signedIn
  };
  // Blocking time swings with the machine's load, so each page runs RUNS times and the median run counts
  const results = [];
  for (let i = 0; i < RUNS; i++) {
    const url = `${BASE}${path}`;
    const measure = () => lighthouse(url, flags, desktop ? desktopConfig : undefined);
    const r = signedIn ? await measureInstalled(url, profile, open, measure) : await measure();
    if (!r) throw new Error(`Lighthouse returned nothing for ${path}`);
    results.push(r);
  }
  const perf = (r) => r.lhr.categories.performance?.score ?? 0;
  const result = results.sort((a, b) => perf(a) - perf(b))[Math.floor(RUNS / 2)];
  const slug = name.replace(/\W+/g, '-');
  writeFileSync(join(OUT, `${slug}.html`), result.report);
  const { categories, audits, runtimeError } = result.lhr;
  if (runtimeError) failures.push(`${name}: ${runtimeError.code} ${runtimeError.message}`);

  const budget = { ...budgets.default, ...budgets[name] };
  const row = { page: name };
  for (const id of CATEGORIES) {
    const score = Math.round((categories[id]?.score ?? 0) * 100);
    row[id] = score;
    const min = budget[id];
    if (min !== undefined && score < min) failures.push(`${name}: ${id} ${score} is below ${min}`);
  }
  for (const [id, label] of Object.entries(METRICS)) {
    const value = audits[id]?.numericValue ?? NaN;
    row[label] = id === 'cumulative-layout-shift' ? Number(value.toFixed(3)) : Math.round(value);
    const max = budget[id];
    if (max !== undefined && !(value <= max)) failures.push(`${name}: ${label} ${row[label]} is above ${max}`);
  }
  // Accessibility problems are listed by name so the log says what to fix
  for (const ref of categories.accessibility?.auditRefs ?? []) {
    const a = audits[ref.id];
    if (ref.weight > 0 && a.score !== null && a.score < 1) row.notes = [row.notes, a.id].filter(Boolean).join(', ');
  }
  rows.push(row);
}

let learnerInstall, adminInstall;
try {
  learnerInstall = await installability('/sign-in');
  adminInstall = await installability('/admin/');
  for (const p of PAGES.filter((p) => !p.signedIn)) await audit(p);

  const page = await context.newPage();
  // This setup page is a desktop window: continue past the note that the learner app is made for phones
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('fluent.desktopOk', '1');
    } catch {
      // about:blank has no storage
    }
  });
  await signIn(page, uniqueEmail('lighthouse'));
  // The service worker has the release cached before the signed-in screens are measured
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
} finally {
  await context.close();
}
for (const p of PAGES.filter((p) => p.signedIn)) await audit(p);

console.log(`Installability: learner ${learnerInstall}; admin ${adminInstall}`);
console.table(rows);

if (process.env.GITHUB_STEP_SUMMARY) {
  const cols = Object.keys(rows[0]);
  const md = [
    '### Lighthouse (mobile emulation, simulated slow 4G; admin on desktop)',
    '',
    `Installability: learner ${learnerInstall}; admin ${adminInstall}`,
    '',
    `| ${cols.join(' | ')} |`,
    `| ${cols.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${cols.map((c) => r[c] ?? '').join(' | ')} |`),
    '',
    failures.length
      ? `**Over budget:**\n\n${failures.map((f) => `- ${f}`).join('\n')}`
      : 'Every page is within budget.',
    ''
  ].join('\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}
writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ rows, failures }, null, 2));

if (failures.length) {
  console.error(`\nOver budget (tools/quality/budgets.json):\n${failures.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('Every page is within budget.');
