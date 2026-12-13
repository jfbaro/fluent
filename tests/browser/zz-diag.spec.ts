/** TEMPORARY diagnosis of a Safari-only failure on PR 45 (Play automatically). Removed before merge. */
import type { Page } from '@playwright/test';
import { settingsSaved, showMeaning } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

type Rec = { inst: string[]; proto: string[] };

async function recordPlays(page: Page, hideEventTiming: boolean): Promise<void> {
  await page.context().addInitScript((hide) => {
    const rec: Rec = { inst: [], proto: [] };
    (window as unknown as { __rec: Rec }).__rec = rec;
    const protoSpeak = SpeechSynthesis.prototype.speak;
    SpeechSynthesis.prototype.speak = function (this: SpeechSynthesis, u: SpeechSynthesisUtterance) {
      rec.proto.push(`say:${u.text.slice(0, 20)}`);
      return protoSpeak.call(this, u);
    };
    const speak = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      rec.inst.push(`say:${u.text.slice(0, 20)}`);
      speak(u);
    };
    if (hide) {
      const types = PerformanceObserver.supportedEntryTypes.filter((t) => t !== 'event');
      Object.defineProperty(PerformanceObserver, 'supportedEntryTypes', { get: () => types });
    }
  }, hideEventTiming);
}

/** Makes garbage until the engine collects, so a wrapper nothing holds on to is dropped */
const churn = (page: Page) =>
  page.evaluate(async () => {
    for (let round = 0; round < 6; round++) {
      let keep: unknown[] = [];
      for (let i = 0; i < 400_000; i++) keep.push({ i, s: `x${i}` });
      keep = [];
      void keep;
      await new Promise((r) => setTimeout(r, 50));
    }
  });

const VARIANTS: [hide: boolean, gc: boolean][] = [
  [false, false],
  [false, false],
  [false, false],
  [true, true],
  [true, true],
  [true, true],
  [false, true],
  [false, true]
];

for (const [i, [hide, gc]] of VARIANTS.entries()) {
  test(`zzdiag ${i} meaning plays on its own, event timing ${hide ? 'hidden' : 'kept'}, gc ${gc}`, async ({
    learner: { page }
  }) => {
    await page.goto('/settings/pronunciation');
    await page.getByRole('switch', { name: 'The meaning, when you turn the card over' }).click();
    await settingsSaved(page, { autoPlayExpression: false, autoPlayMeaning: true });
    await recordPlays(page, hide);
    await page.goto('/');
    await page.waitForSelector('article.card .hero');
    await page.waitForTimeout(500);
    if (gc) await churn(page);
    await showMeaning(page);
    await page.waitForTimeout(1500);
    const state = await page.evaluate(() => ({
      rec: (window as unknown as { __rec: Rec }).__rec,
      own: Object.prototype.hasOwnProperty.call(speechSynthesis, 'speak'),
      face: document.querySelector('article.card')?.getAttribute('data-face')
    }));
    console.log(`ZZDIAG hide=${hide} gc=${gc} ${JSON.stringify(state)}`);
    expect(state.rec.inst.filter((a) => a !== 'say:').length, 'instance patch').toBe(1);
  });
}
