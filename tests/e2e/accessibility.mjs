#!/usr/bin/env node
/**
 * Accessibility audit with axe-core on every learner screen in Day and Night, at 390 and 320 points
 * wide, plus the admin console. WCAG 2.2 A and AA rules. Prints each violation with its elements.
 *
 *   BASE=http://127.0.0.1:8787 node tests/e2e/accessibility.mjs
 */
import { createRequire } from 'node:module';
import { BASE, PHONE, chromium, freshEmail, invite, report, signIn, wait } from './helpers.mjs';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');
const email = freshEmail('a11y');
invite(email);
const { check, finish } = report();

const SCREENS = ['/', '/library', '/library/new', '/progress', '/settings', '/settings/pronunciation', '/settings/downloads', '/settings/account', '/settings/appearance', '/settings/interface', '/settings/explanations', '/settings/new-cards', '/settings/swipe-guide', '/settings/advanced'];

async function audit(page, label) {
  await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  });
  for (const v of result) console.log(`  ${label}: [${v.impact}] ${v.id}: ${v.help}\n      ${v.nodes.join('\n      ')}`);
  check(`${label} has no WCAG A/AA violations`, result.length === 0, result.map((v) => v.id).join(', '));
}

const browser = await chromium.launch();
for (const [scheme, width] of [['light', 390], ['dark', 390], ['light', 320]]) {
  // bypassCSP lets the audit inject axe; the app itself never runs inline script.
  const ctx = await browser.newContext({ ...PHONE, viewport: { width, height: 760 }, colorScheme: scheme, bypassCSP: true });
  const page = await ctx.newPage();
  await signIn(page, email);
  for (const path of SCREENS) {
    await page.goto(`${BASE}${path}`);
    await page.waitForSelector('.screen');
    await wait(500);
    await audit(page, `${path} ${scheme} ${width}`);
  }
  // Answer face and open sheets on the study screen
  await page.goto(`${BASE}/`);
  await page.click('button.show');
  await wait(400);
  await audit(page, `study answer ${scheme} ${width}`);
  await page.click('button.review');
  await wait(400);
  await audit(page, `review sheet ${scheme} ${width}`);
  await page.keyboard.press('Escape');
  await wait(300);
  await page.click('button[aria-label="More actions"]');
  await wait(300);
  await page.click('dialog[open] >> text=Swipe guide');
  await wait(500);
  await audit(page, `gesture guide ${scheme} ${width}`);
  await ctx.close();
}
// Admin console sign-in, phone and desktop (signed-in sections need an admin session; covered by the usage test)
for (const viewport of [{ width: 390, height: 760 }, { width: 1280, height: 900 }]) {
  const ctx = await browser.newContext({ viewport, bypassCSP: true });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin/`);
  await page.waitForSelector('form');
  await audit(page, `admin sign-in ${viewport.width}`);
  await ctx.close();
}
await browser.close();
finish();
