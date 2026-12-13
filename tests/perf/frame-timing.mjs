#!/usr/bin/env node
/**
 * Frame pacing of the study swipe, screen changes, library scroll and the card's turn with the CPU slowed down
 * (CPU_SLOWDOWN, default 4: roughly a mid-range Android phone against a laptop). Also reports layout and
 * style recalculation counts during a drag, which should stay near zero because a drag only composites.
 *
 * Headless Chromium and mouse input are proxies, not physical touch, compositor presentation or display refresh.
 * Real-device rAF timing is another proxy; use platform traces or high-speed video for presented frames.
 *
 *   BASE=http://127.0.0.1:8787 CPU_SLOWDOWN=4 node tests/perf/frame-timing.mjs
 */
import { chromium } from '@playwright/test';
import { PHONE, chromiumLaunchOptions, signIn, uniqueEmail, wait } from '../support/fluent.ts';

const SLOWDOWN = Number(process.env.CPU_SLOWDOWN ?? 4);
const email = uniqueEmail('perf');

const browser = await chromium.launch(chromiumLaunchOptions());
const ctx = await browser.newContext(PHONE);
const page = await ctx.newPage();
await signIn(page, email);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });

const startFrames = () =>
  page.evaluate(() => {
    const w = window;
    w.__frames = [];
    let last = 0;
    const tick = (t) => {
      if (last) w.__frames.push(t - last);
      last = t;
      if (w.__frames) w.__rafId = requestAnimationFrame(tick);
    };
    w.__rafId = requestAnimationFrame(tick);
  });
const stopFrames = () =>
  page.evaluate(() => {
    const w = window;
    cancelAnimationFrame(w.__rafId);
    const d = w.__frames;
    w.__frames = null;
    const sorted = [...d].sort((a, b) => a - b);
    const q = (p) =>
      sorted.length
        ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] * 10) / 10
        : null;
    return {
      frames: d.length,
      p50: q(0.5),
      p95: q(0.95),
      worst: sorted.length ? Math.round(sorted.at(-1) * 10) / 10 : null,
      over20: d.filter((x) => x > 20).length,
      over34: d.filter((x) => x > 34).length
    };
  });
const metrics = async () =>
  Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

async function beginDrag() {
  const box = await page.locator('article.card').boundingBox();
  if (!box) throw new Error('study card is not visible');
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return { x, y };
}

// Continue the SAME pointer gesture from its original coordinates. Measuring a second mouse.down
// while the pointer is already held is not a valid release benchmark.
async function moveDrag(origin, from, to, steps) {
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(origin.x + from + ((to - from) * i) / steps, origin.y);
  }
}

const rows = [];
async function measure(name, run) {
  const before = await metrics();
  await startFrames();
  await run();
  const f = await stopFrames();
  const after = await metrics();
  rows.push({
    name,
    ...f,
    layouts: after.LayoutCount - before.LayoutCount,
    styleRecalcs: after.RecalcStyleCount - before.RecalcStyleCount,
    scriptMs: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000)
  });
}

for (let i = 0; i < 3; i++) {
  // A tap on the card turns it to its back, whose meaning and example make the heavier face to move
  await page.click('article.card .hero');
  await wait(400);
  const direction = i % 2 ? 1 : -1;
  const origin = await beginDrag();
  let released = false;
  try {
    await measure(`drag only (card follows finger) #${i + 1}`, async () => {
      await moveDrag(origin, 0, direction * 140, 30);
    });
    await measure(`release, fly out, next card enters #${i + 1}`, async () => {
      await moveDrag(origin, direction * 140, direction * 260, 6);
      await page.mouse.up();
      released = true;
      await wait(700);
    });
  } finally {
    if (!released) await page.mouse.up();
  }
}
await measure('turn the card over (tap)', async () => {
  await page.click('article.card .hero');
  await wait(500);
});
await measure('push: study to library', async () => {
  await page.click('button[aria-label="Library"]');
  await wait(600);
});
await measure('library scroll (fling)', async () => {
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, 260);
    await wait(16);
  }
  await wait(300);
});
await measure('pop: library to study', async () => {
  await page.click('button[aria-label="Back"]');
  await wait(600);
});

console.log(`CPU slowdown ${SLOWDOWN}x, viewport 390x844 @2x, headless Chromium`);
console.table(rows);
await browser.close();
