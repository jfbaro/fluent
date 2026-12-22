/**
 * Study as nobody planned it (decision 0490): fast-check draws what a learner does, in any order, and the real app does
 * it in the browser: answers, Undo, hides, other tabs, Fluent closed and opened again, no network, another app in front,
 * Save now. After every step the phone's saved study must be exactly what the learner did, and at the end a new phone
 * must get the same from the account. The rules without a screen are in tests/properties (decision 0380).
 *
 *   npm run test:browser -- tests/browser/random-days.spec.ts                             a few days from a fixed seed
 *   FLUENT_WALK_MINUTES=120 npm run test:browser -- tests/browser/random-days.spec.ts     new days for two hours
 *   FLUENT_PROPERTY_SEED=… FLUENT_PROPERTY_PATH=… npm run test:browser -- …               a day that failed, again
 */
import * as fc from 'fast-check';
import type { Browser, Page } from '@playwright/test';
import {
  cardAtRest,
  comeBackAfter,
  offlineReady,
  openTab,
  screenSettled,
  showMeaning,
  signIn,
  swipeCard,
  uniqueEmail,
  type TabName
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';
import { hideCard, savedStudy } from '../support/learners.ts';

const env = process.env;
const MINUTES = Number(env.FLUENT_WALK_MINUTES ?? 0);
const DAYS = 4;
/** Fluent undoes the last 20 things (UNDO_DEPTH), while it stays open */
const UNDO_DEPTH = 20;

const GRADES = { '1': 1, '2': 3, '3': 4 } as const;
/** The default swipe layout: left Missed it, right Knew it, up Mastered */
const SWIPES = { '1': [-220, 0], '2': [220, 0], '3': [0, -260] } as const;

const step = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.record({
      do: fc.constant('answer' as const),
      key: fc.constantFrom('1' as const, '2' as const, '3' as const),
      how: fc.constantFrom('key' as const, 'swipe' as const),
      turned: fc.boolean()
    })
  },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('undo' as const) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('hide' as const) }) },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant('visit' as const),
      tab: fc.constantFrom<TabName>('Listen', 'Library', 'Progress', 'Settings')
    })
  },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('open again' as const) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('network' as const) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('another app' as const), minutes: fc.nat({ max: 30 }) }) }
);
type Step = typeof step extends fc.Arbitrary<infer T> ? T : never;

/** What the learner did, kept beside the app */
interface Day {
  /** `card grade`, oldest first */
  answers: string[];
  hidden: Set<string>;
  undo: ({ answer: string } | { hid: string })[];
  offline: boolean;
}

/** The ID of the card on screen, found by its words in the catalog this page runs; null when the round is over */
async function cardOnScreen(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const hero = document.querySelector('article.card .hero');
    if (!hero) return null;
    const plain = (text: string) =>
      text
        .replace(/\u2011/g, '-')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
    const held = window as unknown as { fluentTerms?: Map<string, string> };
    if (!held.fluentTerms) {
      const url = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
      const manifest = await (await fetch(url)).json();
      const catalog = (await (await fetch(manifest.content.catalog)).json()) as { cards: { i: string; t: string }[] };
      held.fluentTerms = new Map(catalog.cards.map((c) => [plain(c.t), c.i]));
    }
    return held.fluentTerms.get(plain(hero.textContent ?? '')) ?? `unknown: ${hero.textContent}`;
  });
}

/** The phone holds exactly what the learner did, and never shows a card they hid */
async function agrees(page: Page, day: Day, after: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const { answers, hidden } = await savedStudy(page);
        const inOrder = answers
          .map((a) => a.split(' '))
          .sort((a, b) => Number(a[1]) - Number(b[1]))
          .map(([card, , grade]) => `${card} ${grade}`);
        return { answers: inOrder, hidden };
      },
      { message: `saved study after ${after}` }
    )
    .toEqual({ answers: day.answers, hidden: [...day.hidden].sort() });
  if (new URL(page.url()).pathname !== '/') return;
  const shown = await cardOnScreen(page);
  if (shown) expect(day.hidden.has(shown), `${shown} is hidden, on screen after ${after}`).toBe(false);
}

async function doStep(page: Page, day: Day, s: Step): Promise<void> {
  if (s.do === 'network') {
    day.offline = !day.offline;
    await page.context().setOffline(day.offline);
    return;
  }
  if (s.do === 'visit') return openTab(page, s.tab);
  if (s.do === 'another app') return comeBackAfter(page, s.minutes * 60_000);
  if (new URL(page.url()).pathname !== '/') await openTab(page, 'Study');
  if (s.do === 'open again') {
    await page.goto('/');
    await page.locator('nav.tabs').waitFor();
    await screenSettled(page);
    // Undo reaches back only while Fluent stays open
    day.undo = [];
    return;
  }
  if (s.do === 'undo') {
    await page.keyboard.press('z');
    const last = day.undo.pop();
    if (!last) return;
    if ('hid' in last) day.hidden.delete(last.hid);
    else day.answers.splice(day.answers.lastIndexOf(last.answer), 1);
    return;
  }
  // A learner acts on the card they see: wait until the last one has flown off and this one has landed
  if (await page.locator('article.card .hero').count()) await cardAtRest(page);
  const card = await cardOnScreen(page);
  // The round is over: nothing to answer or hide
  if (!card) return;
  if (s.do === 'hide') {
    await hideCard(page);
    day.hidden.add(card);
    day.undo.push({ hid: card });
  } else {
    // Undo brings a card back on the side it was rated from, so it may show its meaning already
    if (s.turned && (await page.locator('article.card').getAttribute('data-face')) === 'question')
      await showMeaning(page);
    const [dx, dy] = SWIPES[s.key];
    if (s.how === 'swipe') await swipeCard(page, dx, dy);
    else await page.keyboard.press(s.key);
    const answer = `${card} ${GRADES[s.key]}`;
    day.answers.push(answer);
    day.undo.push({ answer });
  }
  if (day.undo.length > UNDO_DEPTH) day.undo.shift();
}

async function phone(browser: Browser, email: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, email);
  return { page, close: () => context.close() };
}

test('whatever a learner does, in any order, the phone keeps exactly that and a new phone gets the same @C-SYNC-01 @C-SYNC-02', async ({
  browser
}) => {
  test.setTimeout(MINUTES ? (MINUTES + 15) * 60_000 : 300_000);
  let days = 0;
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 8, maxLength: MINUTES ? 40 : 16 }), async (steps) => {
      const email = uniqueEmail(`random day ${++days}`);
      const { page, close } = await phone(browser, email);
      try {
        const day: Day = { answers: [], hidden: new Set(), undo: [], offline: false };
        await offlineReady(page);
        for (const s of steps) {
          await doStep(page, day, s);
          await agrees(page, day, JSON.stringify(s));
        }

        await page.context().setOffline(false);
        await page.goto('/settings/account');
        await page.getByRole('button', { name: 'Save now' }).click();
        await expect(page.locator('.toast')).toContainText('Your progress is saved in your account.');
        const saved = await savedStudy(page);
        const other = await phone(browser, email);
        try {
          expect(await savedStudy(other.page), 'a new phone').toEqual(saved);
        } finally {
          await other.close();
        }
      } finally {
        await close();
      }
    }),
    {
      seed: Number(env.FLUENT_PROPERTY_SEED ?? (MINUTES ? Date.now() % 0x7fff_ffff : 490)),
      ...(env.FLUENT_PROPERTY_PATH ? { path: env.FLUENT_PROPERTY_PATH } : {}),
      numRuns: MINUTES ? 100_000 : DAYS,
      ...(MINUTES ? { interruptAfterTimeLimit: MINUTES * 60_000, markInterruptAsFailure: false } : {}),
      // Shrinking plays many more days, so only a long run spends the time on it
      endOnFailure: !MINUTES
    }
  );
  test.info().annotations.push({ type: 'days', description: String(days) });
});
