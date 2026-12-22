#!/usr/bin/env node
/**
 * Frame pacing of the study swipe, screen changes, library scroll, the card's turn and Translate in place with the CPU
 * slowed down in Chromium only (CPU_SLOWDOWN, default 4). WebKit uses the runner's normal speed.
 * Chromium also reports layout and style recalculations separately.
 *
 * Mouse input and rAF intervals are proxies. Only physical tests can establish touch-to-display latency. The last two
 * rows are the runner's own floor: a page with nothing of Fluent in it (decision 0560).
 *
 *   BASE=http://127.0.0.1:8787 CPU_SLOWDOWN=4 node tests/perf/frame-timing.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit } from '@playwright/test';

import {
  BASE,
  cardAtRest,
  showMeaning,
  heroText,
  PHONE,
  chromiumLaunchOptions,
  signIn,
  seenGestureDemo,
  tabLink,
  turnOnTranslationAssistance,
  uniqueEmail,
  wait
} from '../support/fluent.ts';

import { summarize } from '../../apps/learner/src/lib/usage/frame-stats.ts';
import { studyDrag } from './study-drag.mjs';
import { appShadow, flyCard, floorPage, scrollList } from './runner-floor.mjs';
const SLOWDOWN = Number(process.env.CPU_SLOWDOWN ?? 4);
for (const engine of [chromium, webkit]) await measurePhone(engine);

async function measurePhone(engine) {
  const chrome = engine === chromium;
  const email = uniqueEmail('perf');
  const startedAt = new Date().toISOString();

  const browser = await engine.launch(chrome ? chromiumLaunchOptions() : {});
  try {
    const ctx = await browser.newContext({ ...PHONE, baseURL: BASE });
    await seenGestureDemo(ctx);
    const page = await ctx.newPage();
    await signIn(page, email);
    // The back of each card offers Translate, which the last rows measure (decision 0118)
    await turnOnTranslationAssistance(page);
    await page.goto('/');
    await page.waitForSelector('article.card .hero');
    const cdp = chrome ? await ctx.newCDPSession(page) : null;
    await cdp?.send('Performance.enable');
    await cdp?.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });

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
    const stopFrames = async () => {
      const d = await page.evaluate(() => {
        const w = window;
        cancelAnimationFrame(w.__rafId);
        const d = w.__frames;
        w.__frames = null;
        return d;
      });
      const stats = summarize(d);
      if (!d.length) throw new Error('No frame intervals measured');
      const sorted = [...d].sort((a, b) => a - b);
      const q = (p) => Math.round(sorted[Math.ceil(p * sorted.length) - 1] * 10) / 10;
      return {
        frames: d.length,
        callbackHz: stats?.hz ?? null,
        slow: stats?.slow ?? null,
        severe: stats?.severe ?? null,
        onTimePercent: stats ? (100 * (stats.frames - stats.slow)) / stats.frames : null,
        p50: q(0.5),
        p95: q(0.95),
        worst: Math.round(sorted.at(-1) * 10) / 10,
        over20: d.filter((x) => x > 20).length,
        over34: d.filter((x) => x > 34).length
      };
    };
    const metrics = async () =>
      cdp && Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

    const rows = [];
    async function measure(name, run) {
      const before = await metrics();
      await startFrames();
      const start = performance.now();
      await run();
      const elapsedMs = Math.round(performance.now() - start);
      const f = await stopFrames();
      const after = await metrics();
      rows.push({
        name,
        elapsedMs,
        ...f,
        ...(after &&
          before && {
            layouts: after.LayoutCount - before.LayoutCount,
            styleRecalcs: after.RecalcStyleCount - before.RecalcStyleCount,
            scriptMs: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000)
          })
      });
    }

    for (let i = 0; i < 3; i++) {
      // A tap on the card turns it to its back, whose meaning and example make the heavier face to move
      const term = await heroText(page);
      await showMeaning(page);
      await studyDrag(
        page,
        i,
        measure,
        async () => {
          await page.waitForFunction(
            (previous) => {
              const current = document.querySelector('article.card .hero')?.textContent?.trim();
              return current && current !== previous;
            },
            term,
            { timeout: 5000 }
          );
          await cardAtRest(page);
        },
        !chrome
      );
    }
    await measure('turn the card over (tap)', async () => {
      await showMeaning(page);
    });
    // The meaning and example change places with their translation: opacity and transform only
    await measure('translate in place (tap)', async () => {
      await page.click('article.card button.translate');
      await wait(500);
    });
    await measure('back to English (tap)', async () => {
      await page.click('article.card button.translate');
      await wait(500);
    });
    // Study and Library are tabs since decision 0084
    await measure('tab: study to library', async () => {
      await tabLink(page, 'Library').click();
      await wait(600);
    });
    const list = page.locator('.list');
    await list.waitFor();
    if (chrome) await list.hover();
    await measure(chrome ? 'library scroll (fling)' : 'library scroll (scripted)', async () => {
      for (let i = 0; i < 20; i++) {
        // Mobile WebKit has no Playwright wheel input. Exercise the same virtual list and label the difference.
        if (chrome) await page.mouse.wheel(0, 260);
        else await list.evaluate((el) => el.scrollBy(0, 260));
        await wait(16);
      }
      await wait(300);
    });
    if (!(await list.evaluate((el) => el.scrollTop > 0))) throw new Error('Library did not scroll');
    await measure('tab: library to study', async () => {
      await tabLink(page, 'Study').click();
      await wait(600);
    });

    // The same measurement on a page with nothing of Fluent in it: what this runner can do at best (decision 0560)
    const shadow = await appShadow(page);
    await page.goto('about:blank');
    await page.setContent(floorPage(shadow));
    await measure('runner floor: a blank card with the app shadow flies off', () => flyCard(page));
    await measure('runner floor: a plain list scrolled by script', () => scrollList(page));

    console.log(engine.name(), chrome ? `CPU slowdown ${SLOWDOWN}x` : 'native runner speed', PHONE.viewport);
    console.table(rows);
    mkdirSync('build/quality', { recursive: true });
    writeFileSync(
      chrome ? 'build/quality/frame-timing.json' : 'build/quality/frame-timing-webkit.json',
      JSON.stringify(
        {
          startedAt,
          revision: process.env.GITHUB_SHA ?? null,
          browser: browser.version(),
          cpuSlowdown: chrome ? SLOWDOWN : 1,
          viewport: PHONE.viewport,
          mode: `${engine.name()} mouse and rAF proxy`,
          rows
        },
        null,
        2
      ) + '\n'
    );
  } finally {
    await browser.close();
  }
}
