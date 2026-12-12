#!/usr/bin/env node
/** Audio path (spec 6.2, A24): verified clips are prefetched for the visible card and served offline with byte ranges. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:8787';
const LOG = process.env.WRANGLER_LOG ?? '/tmp/wrangler.log';
const EMAIL = process.env.EMAIL ?? 'audio@example.com';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
await page.goto(`${BASE}/`);
await page.fill('#email', EMAIL);
await page.click('button[type=submit]');
await page.waitForURL('**/sign-in/code');
await wait(800);
const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`sign-in code for ${EMAIL.replace('.', '\\.')}: (\\d{6})`, 'g'))].at(-1)[1];
await page.locator('.hidden-input').fill(code);
await page.waitForSelector('article.card');
await page.waitForFunction(() => navigator.serviceWorker?.controller);
await page.click('dialog[open] >> text=Got it').catch(() => undefined);
await page.reload();
await page.waitForSelector('article.card');
await wait(3000);

const clip = await page.evaluate(async () => {
  const meta = document.querySelector('meta[name="fluent-release-manifest"]').content;
  const manifest = await (await fetch(meta)).json();
  const audio = await (await fetch(manifest.content.audioIndex)).json();
  const id = Object.keys(audio.clips)[0];
  return { id, url: audio.clips[id].t[0], bytes: audio.clips[id].t[2] };
});
check('audio index lists clips', !!clip.url, clip.url);

await context.setOffline(true);
const ranged = await page.evaluate(async (url) => {
  const r = await fetch(url, { headers: { Range: 'bytes=0-99' } });
  return { status: r.status, length: (await r.arrayBuffer()).byteLength, range: r.headers.get('Content-Range') };
}, clip.url);
check('offline byte-range request served from the verified cache', ranged.status === 206 && ranged.length === 100, JSON.stringify(ranged));
const full = await page.evaluate(async (url) => (await (await fetch(url)).arrayBuffer()).byteLength, clip.url);
check('offline full clip matches the published size', full === clip.bytes, `${full} bytes`);

const played = await page.evaluate(async (url) => {
  const a = new Audio(url);
  try {
    await a.play();
    await new Promise((r) => setTimeout(r, 400));
    return { ok: !a.paused || a.ended, time: a.currentTime };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}, clip.url);
check('clip plays offline in the browser', played.ok, JSON.stringify(played));
await context.setOffline(false);
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} audio checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
