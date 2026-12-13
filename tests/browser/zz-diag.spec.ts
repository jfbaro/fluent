/** TEMPORARY diagnosis of a Safari-only failure on PR 45 (Play automatically). Removed before merge. */
import type { Page } from '@playwright/test';
import { settingsSaved, showMeaning } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

async function recordPlays(page: Page, hideEventTiming: boolean): Promise<void> {
  await page.context().addInitScript((hide) => {
    const asked: string[] = [];
    (window as unknown as { __asked: string[] }).__asked = asked;
    const all: string[] = [];
    (window as unknown as { __all: string[] }).__all = all;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      all.push(`play:${this.src.slice(0, 60)}`);
      console.info(`[rec] play ${this.src.slice(0, 40)}`);
      if (!this.src.startsWith('blob:')) asked.push(this.src);
      return play.call(this);
    };
    if ('speechSynthesis' in window) {
      const speak = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        all.push(`say:${u.text}`);
        console.info(`[rec] say ${u.text.slice(0, 20)}`);
        if (u.text) asked.push(`say:${u.text}`);
        speak(u);
      };
    }
    addEventListener('unhandledrejection', (e) => console.info(`[rec] rejection ${String(e.reason)}`));
    addEventListener('error', (e) => console.info(`[rec] error ${e.message}`));
    if (hide) {
      const types = PerformanceObserver.supportedEntryTypes.filter((t) => t !== 'event');
      Object.defineProperty(PerformanceObserver, 'supportedEntryTypes', { get: () => types });
    }
  }, hideEventTiming);
}

for (const [i, hide] of [false, false, false, true, false, false, false, true].entries()) {
  test(`zzdiag ${i} meaning plays on its own, event timing ${hide ? 'hidden' : 'kept'}`, async ({
    learner: { page }
  }) => {
    const log: string[] = [];
    page.on('console', (m) => {
      if (!m.text().includes('cross-origin isolated')) log.push(`console.${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) log.push(`navigated: ${f.url()}`);
    });
    await page.goto('/settings/pronunciation');
    await page.getByRole('switch', { name: 'The meaning, when you turn the card over' }).click();
    await settingsSaved(page, { autoPlayExpression: false, autoPlayMeaning: true });
    await recordPlays(page, hide);
    await page.goto('/');
    await page.waitForSelector('article.card .hero');
    await page.waitForTimeout(500);
    log.push(`before: ${JSON.stringify(await page.evaluate(() => (window as unknown as { __all: string[] }).__all))}`);
    await showMeaning(page);
    await page.waitForTimeout(2000);
    const state = await page.evaluate(() => ({
      all: (window as unknown as { __all: string[] }).__all,
      face: document.querySelector('article.card')?.getAttribute('data-face'),
      types: PerformanceObserver.supportedEntryTypes,
      speech: 'speechSynthesis' in window,
      lang: document.documentElement.lang,
      play: document.querySelectorAll('button[aria-label^="Play"]').length,
      pending: Object.keys(localStorage).filter((k) => k.includes('prefs')),
      speak: String(speechSynthesis.speak).slice(0, 40),
      mediaPlay: String(HTMLMediaElement.prototype.play).slice(0, 40)
    }));
    log.push(`after: ${JSON.stringify(state)}`);
    console.log(`ZZDIAG hide=${hide}\n${log.join('\n')}`);
    expect(state.all.filter((a) => !a.startsWith('play:blob') && a !== 'say:').length).toBe(1);
  });
}
