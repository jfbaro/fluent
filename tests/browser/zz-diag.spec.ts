/** TEMPORARY diagnosis of a Safari-only failure on PR 45 (Play automatically). Removed before merge. */
import type { Page } from '@playwright/test';
import { cardAtRest, settingsSaved, showMeaning } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** audio.spec's recorder, plus the same calls seen on the prototypes */
async function recordPlays(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const w = window as unknown as { __asked: string[]; __proto: string[] };
    const proto: string[] = [];
    w.__proto = proto;
    const protoSpeak = SpeechSynthesis.prototype.speak;
    SpeechSynthesis.prototype.speak = function (this: SpeechSynthesis, u: SpeechSynthesisUtterance) {
      if (u.text) proto.push(`say:${u.text.slice(0, 20)}`);
      return protoSpeak.call(this, u);
    };
    // As in audio.spec.ts
    const asked: string[] = [];
    w.__asked = asked;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!this.src.startsWith('blob:')) asked.push(this.src);
      return play.call(this);
    };
    if ('speechSynthesis' in window) {
      const speak = speechSynthesis.speak.bind(speechSynthesis);
      speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        if (u.text) asked.push(`say:${u.text}`);
        speak(u);
      };
    }
  });
}

const asked = (page: Page) => page.evaluate(() => (window as unknown as { __asked: string[] }).__asked.length);
const report = (page: Page) =>
  page.evaluate(() => ({
    asked: (window as unknown as { __asked: string[] }).__asked.map((a) => a.slice(0, 30)),
    proto: (window as unknown as { __proto: string[] }).__proto,
    own: Object.prototype.hasOwnProperty.call(speechSynthesis, 'speak')
  }));

for (let round = 0; round < 4; round++) {
  test.describe(`zzdiag round ${round}`, () => {
    const expressionSwitch = (page: Page) => page.getByRole('switch', { name: 'The expression, when a card appears' });
    const meaningSwitch = (page: Page) =>
      page.getByRole('switch', { name: 'The meaning, when you turn the card over' });

    test('both switches', async ({ learner: { page } }) => {
      await recordPlays(page);
      await page.reload();
      await page.waitForSelector('article.card .hero');
      await showMeaning(page);
      await page.waitForTimeout(500);
      expect(await asked(page)).toBe(0);
      await page.goto('/settings/pronunciation');
      await expressionSwitch(page).click();
      await meaningSwitch(page).click();
      await settingsSaved(page, { autoPlayExpression: true, autoPlayMeaning: true });
      await page.goto('/');
      await page.waitForSelector('article.card .hero');
      await expect.poll(() => asked(page), 'the expression').toBe(1);
      await showMeaning(page);
      await page.waitForTimeout(1500);
      const seen = await report(page);
      console.log(`ZZDIAG both round=${round} ${JSON.stringify(seen)}`);
      expect(seen.asked.length, 'the meaning').toBe(2);
      await cardAtRest(page);
    });

    test('meaning only', async ({ learner: { page } }) => {
      await page.goto('/settings/pronunciation');
      await meaningSwitch(page).click();
      await settingsSaved(page, { autoPlayExpression: false, autoPlayMeaning: true });
      await recordPlays(page);
      await page.goto('/');
      await page.waitForSelector('article.card .hero');
      await page.waitForTimeout(500);
      expect(await asked(page)).toBe(0);
      await showMeaning(page);
      await page.waitForTimeout(1500);
      const seen = await report(page);
      console.log(`ZZDIAG meaning round=${round} ${JSON.stringify(seen)}`);
      expect(seen.asked.length).toBe(1);
    });
  });
}
