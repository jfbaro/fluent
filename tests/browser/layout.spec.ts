/**
 * Every screen fits a 320 pt phone and 130% text, in every interface language, without sideways scrolling, cut-off
 * controls, cut-off titles or words broken although they fit on a line; and the type keeps its rules
 * (docs/design/README.md, Typography): an expression is never split by an inserted hyphen, icons centre on their text,
 * a dot between facts has a space each side, and an email address breaks after its @.
 */
import { en } from '../../apps/learner/src/lib/i18n/strings.ts';
import fr from '../../apps/learner/src/lib/i18n/strings-fr.ts';
import es from '../../apps/learner/src/lib/i18n/strings-es.ts';
import pt from '../../apps/learner/src/lib/i18n/strings-pt-br.ts';
import type { Locator, Page } from '@playwright/test';
import { brokenWords, lineBreaks, splitWords } from '../support/typography.ts';
import { seedDemoHistory } from '../support/demo-history.ts';
import {
  LANGUAGES,
  addExpression,
  openTab,
  planOnly,
  cardAtRest,
  fadesAtEnd,
  footShowsEdge,
  screenSettled,
  settled,
  showMeaning,
  shownLines,
  signIn,
  toCodeSignIn,
  turnOnTranslationAssistance,
  uniqueEmail,
  useInterface,
  wait
} from '../support/fluent.ts';
import { recordedCards, saveMisses } from '../support/listen.ts';
import { screenLoaded } from '../support/screen-loaded.ts';
import { expect, test } from './fixtures.ts';

const SCREENS = [
  '/',
  '/library',
  '/library/new',
  '/progress',
  '/settings',
  '/settings/pronunciation',
  '/settings/downloads',
  '/settings/account',
  '/settings/appearance',
  '/settings/interface',
  '/settings/explanations',
  '/settings/new-cards',
  '/settings/swipe-guide',
  '/settings/study',
  '/settings/about',
  '/settings/report-issue',
  '/settings/reminders'
];

/** Elements that reach past the screen edge, other than the swipe labels that wait off the card */
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    if (document.scrollingElement!.scrollWidth > innerWidth + 1)
      out.push(`page scrolls sideways (${document.scrollingElement!.scrollWidth} > ${innerWidth})`);
    for (const el of document.querySelectorAll<HTMLElement>(
      '.screen button, .screen a, .screen input, .screen p, .screen h1, .screen h2, .screen span, .screen .value, .screen .term'
    )) {
      if (el.closest('.label[aria-hidden], .layer.under, [inert], .visually-hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > innerWidth + 1 || r.left < -1))
        out.push(
          `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${el.textContent?.trim().slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)}`
        );
    }
    return out;
  });
}

/**
 * Words that do not fit where they are shown: a top bar title cut short, or a segmented control label wider than
 * its segment. Both shrink to fit instead, as on iOS, and a title takes a second line before anything is cut.
 */
async function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const layer = (el: Element) => !el.closest('.layer.under, [inert]');
    for (const title of [...document.querySelectorAll<HTMLElement>('.screen .bar .title')].filter(layer))
      if (title.scrollWidth > title.clientWidth + 1 || title.scrollHeight > title.clientHeight + 1)
        out.push(`title "${title.textContent?.trim()}" is cut off`);
    for (const button of [...document.querySelectorAll<HTMLElement>('.screen [role=radiogroup] button')].filter(
      layer
    )) {
      if (!button.closest('.seg')) continue;
      const range = document.createRange();
      range.selectNodeContents(button);
      const text = range.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      // Spilling out, or cut short with an ellipsis inside the segment
      const clipped = [...button.querySelectorAll<HTMLElement>('*')].some((el) => el.scrollWidth > el.clientWidth + 1);
      if (clipped || text.width > box.width + 1 || text.height > box.height + 1 || text.left < box.left - 1)
        out.push(`segment "${button.getAttribute('aria-label') ?? button.innerText.trim()}" is cut off`);
    }
    return out;
  });
}

for (const [label, width, zoom, regression] of [
  ['320 pt', 320, 1, ' (R26)'],
  ['130% text', 390, 1.3, ' (R4)']
] as const) {
  for (const [language, code] of LANGUAGES) {
    test(`every screen fits at ${label} in ${language}${regression}`, { tag: '@regression' }, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      await signIn(page, uniqueEmail(`layout-${width}-${code}`));
      const ids = await seedDemoHistory(page);
      if (code !== 'en') await useInterface(page, language, code);
      for (const path of [...SCREENS, `/library/${ids.hidden}`]) {
        await page.goto(path);
        await screenLoaded(page);
        if (zoom !== 1) await page.evaluate((z) => (document.documentElement.style.zoom = String(z)), zoom);
        await wait(350);
        if (path === '/') {
          await showMeaning(page);
          await wait(300);
        }
        expect(await overflowing(page), path).toEqual([]);
        expect(await brokenWords(page), path).toEqual([]);
      }
    });
  }
}

test(
  'a translation arriving during a resize keeps the hidden expression readable above Restore (R473)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    const { hidden } = await seedDemoHistory(page);
    await useInterface(page, 'Español', 'es');
    await page.goto('/library/' + hidden);
    const translation = page.locator('.explanation > .translation[lang="es"]');
    await expect(translation).toBeAttached();
    await page.evaluate(() => (document.documentElement.style.zoom = '1.3'));
    await settled(page);

    // Replay the late translation at the instant the last line is measured.
    // The console fixture catches a second notification at the same depth.
    await translation.evaluate(async (block) => {
      const next = block.nextElementSibling!;
      block.remove();
      await new Promise(requestAnimationFrame);
      await new Promise<void>((resolve) => {
        const observer = new ResizeObserver(() => {
          observer.disconnect();
          next.before(block);
          resolve();
        });
        observer.observe(next);
      });
    });
    await settled(page);
    await expect(translation).toBeAttached();
    await expect.poll(() => fadesAtEnd(page)).toBe(true);
    await expect.poll(() => footShowsEdge(page)).toBe(true);
    await expect(page.locator('.surface > .foot button')).toBeInViewport();
    expect(await overflowing(page)).toEqual([]);
  }
);

test('every scroll area keeps its own layer, so a scrolled frame never repaints the surface and its shadow (0560)', async ({
  learner: { page }
}) => {
  const layer = () =>
    page
      .locator('.stack > .layer:not(.under) :is(.scroll, [data-tab-scroll])')
      .first()
      .evaluate((area) => getComputedStyle(area).willChange);
  // A tab's long list, and a plain screen's scroll area
  await openTab(page, 'Library');
  await expect.poll(layer).toBe('transform');
  await openTab(page, 'Settings');
  await expect.poll(layer).toBe('transform');
});

test('a change inside a screen or a Library row never makes the phone lay out and paint what is around it (0580)', async ({
  learner: { page }
}) => {
  await openTab(page, 'Library');
  const top = page.locator('.stack > .layer:not(.under)');
  for (const part of ['.screen', '.vlist li'])
    await expect
      .poll(() =>
        top
          .locator(part)
          .first()
          .evaluate((el) => getComputedStyle(el).contain)
      )
      .toBe('layout paint');
});

test(
  'the Progress selection stays inside its control when French labels stack or return to one row (R268)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDemoHistory(page);
    await useInterface(page, 'Français', 'fr');
    await page.goto('/progress');
    const group = page.getByRole('radiogroup').first();
    await expect(group).toBeVisible();
    const results = await group.evaluate(async (el) => {
      await document.fonts.ready;
      const thumb = el.querySelector<HTMLElement>('.thumb')!;
      const sample = async (size: number) => {
        document.documentElement.style.setProperty('--text-unit', size + 'px');
        await new Promise(requestAnimationFrame);
        const box = el.getBoundingClientRect();
        const animations = thumb.getAnimations();
        // Sample the first part of the change even on a fast phone.
        for (const animation of animations) {
          animation.pause();
          animation.currentTime = Number(animation.effect!.getComputedTiming().duration) / 10;
        }
        const selected = thumb.getClientRects().length ? thumb : el.querySelector<HTMLElement>('[aria-checked=true]')!;
        const rect = selected.getBoundingClientRect();
        const inside =
          rect.width > 0 &&
          getComputedStyle(selected).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          rect.left >= box.left - 1 &&
          rect.right <= box.right + 1 &&
          rect.top >= box.top - 1 &&
          rect.bottom <= box.bottom + 1;
        for (const animation of animations) animation.finish();
        return { stacked: el.hasAttribute('data-overfull'), inside };
      };
      return [await sample(1), await sample(2), await sample(1)];
    });
    expect(results).toEqual([
      { stacked: false, inside: true },
      { stacked: true, inside: true },
      { stacked: false, inside: true }
    ]);
  }
);

test(
  'a switch row keeps the longest word of its label whole, and the switch goes under the label when they do not fit (R134)',
  { tag: '@regression' },
  async ({ page }) => {
    // Settings › Account › Save automatically: "automaticamente", "automáticamente" and "automatiquement" are the
    // longest words of any switch row, and the switch took the width they needed
    await page.setViewportSize({ width: 360, height: 640 });
    await signIn(page, uniqueEmail('layout-switch'));
    for (const [language, code] of LANGUAGES.filter(([, c]) => c !== 'en')) {
      await useInterface(page, language, code);
      await page.goto('/settings/account');
      await screenLoaded(page);
      await page.evaluate(() => (document.documentElement.style.zoom = '1.3'));
      await wait(350);
      expect(await overflowing(page), language).toEqual([]);
      expect(await brokenWords(page), language).toEqual([]);
    }
  }
);

test('Translate in place fits a 320 pt phone and 130% text in Portuguese and Spanish: no word broken or cut off, nothing past the edge, and Translate stays where it was (decision 0118)', async ({
  learner: { page }
}) => {
  await cardAtRest(page);
  for (const language of ['pt-BR', 'es'] as const) {
    await turnOnTranslationAssistance(page, language);
    for (const [width, zoom] of [
      [320, 1],
      [390, 1.3]
    ] as const) {
      const where = `${language} at ${width} pt, ${zoom * 100}% text`;
      await page.setViewportSize({ width, height: 640 });
      await page.goto('/');
      await page.waitForSelector('article.card .hero');
      await page.evaluate((z) => (document.documentElement.style.zoom = String(z)), zoom);
      await wait(350);
      await showMeaning(page);
      const translate = page.locator('article.card button.translate');
      await translate.scrollIntoViewIfNeeded();
      const before = await translate.boundingBox();
      for (const state of ['English', 'translated']) {
        if (state === 'translated') {
          await translate.click();
          await settled(page);
          expect(await shownLines(page), where).toEqual([
            expect.stringMatching(new RegExp(`^${language}: `)),
            expect.stringMatching(new RegExp(`^${language}: `))
          ]);
        }
        expect(await overflowing(page), `${where}, ${state}`).toEqual([]);
        expect(await brokenWords(page), `${where}, ${state}`).toEqual([]);
        expect((await translate.boundingBox())?.y, `${where}, ${state}`).toBe(before?.y);
      }
    }
  }
});

// A foldable iPhone: the outer screen (about 466 x 678 pt) and the inner one (about 626 x 890 pt). Fluent stays a
// phone app. Keep the layout checks after the learner chooses to continue for this visit (0164).
for (const [label, size] of [
  ['folded', { width: 466, height: 678 }],
  ['unfolded', { width: 626, height: 890 }]
] as const) {
  test(`every screen fits a foldable iPhone ${label}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByRole('dialog', { name: 'Optimized for rectangular phone screens' }).getByRole('button').click();
    await signIn(page, uniqueEmail(`layout-fold-${label}`));
    const ids = await seedDemoHistory(page);
    await useInterface(page, 'Português', 'pt-BR');
    for (const path of [...SCREENS, `/library/${ids.hidden}`]) {
      await page.goto(path);
      await screenLoaded(page);
      await wait(350);
      if (path === '/') {
        await showMeaning(page);
        await wait(300);
      }
      expect(await overflowing(page), path).toEqual([]);
      expect(await brokenWords(page), path).toEqual([]);
    }
  });
}

test(
  'titles and segmented labels shrink to fit instead of being cut off, in French and Portuguese at 320 pt (R27)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await signIn(page, uniqueEmail('layout-cut-off'));
    await seedDemoHistory(page);
    for (const [language, code] of LANGUAGES) {
      await useInterface(page, language, code);
      for (const path of SCREENS) {
        await page.goto(path);
        await screenLoaded(page);
        await wait(350);
        expect(await cutOff(page), `${code} ${path}`).toEqual([]);
        // The selected label is set bolder: choosing any segment must not cut it either
        for (const segment of await page.locator('.screen .seg [role=radio]').all()) {
          await segment.click();
          await wait(250);
          expect(await cutOff(page), `${code} ${path} after choosing ${await segment.innerText()}`).toEqual([]);
        }
      }
    }
  }
);
test(
  'the longest review interval stays fully visible when selected on a narrow phone (R264)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/settings/study');
    const group = page.getByRole('radiogroup', { name: 'Maximum interval' });
    const century = group.getByRole('radio', { name: '36,500 days, about 100 years' });
    await group.getByRole('radio').first().click();
    await settled(page);
    const size = await century.evaluate((el) => getComputedStyle(el).fontSize);
    await century.click();
    await expect(century).toBeChecked();
    await settled(page);
    await expect(century).toHaveCSS('font-size', size);
    expect(await cutOff(page)).toEqual([]);
  }
);

/** Whether a tap at the centre and near both ends of the control lands on it, inside the visible screen */
async function tappable(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 0) return false;
    const y = r.top + r.height / 2;
    return [r.left + 6, r.left + r.width / 2, r.right - 6].every((x) => el.contains(document.elementFromPoint(x, y)));
  }, selector);
}

test(
  'a long expression on a short phone keeps the meaning, the ratings, Mastered and Hide card within reach on both faces (R14)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page, uniqueEmail('layout-long'));
    await addExpression(
      page,
      'you can lead a horse to water but you can’t make it drink',
      'You can give someone an opportunity, but you cannot force them to take it, however good it is for them.'
    );
    await page.goto('/');
    await expect(page.locator('article.card .hero')).toContainText('lead a horse');
    const controls = ['button.rating-left', 'button.rating-right', 'button.slot-up', 'button.slot-down'];
    for (const control of controls) expect(await tappable(page, control), `front: ${control}`).toBe(true);
    await showMeaning(page);
    await page.waitForFunction(() => !document.querySelector('.card-copy'));
    for (const control of controls) expect(await tappable(page, control), `back: ${control}`).toBe(true);
    // The meaning can be brought into view inside the card, above the ratings
    await page.locator('article.card .meaning').scrollIntoViewIfNeeded();
    const meaning = (await page.locator('article.card .meaning').boundingBox())!;
    const foot = (await page.locator('article.card .foot').boundingBox())!;
    expect(meaning.y).toBeLessThan(foot.y);
    expect(meaning.y).toBeGreaterThanOrEqual(0);
  }
);

test(
  'an expression on its page keeps every word whole: no hyphen is ever added, a long word makes the title smaller (R28)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page, uniqueEmail('layout-whole-words'));
    for (const term of ['throw the baby out with the bathwater when restructuring', 'undifferentiated heavy lifting']) {
      await addExpression(page, term);
      await expect(page.locator('h1.hero')).toHaveText(term);
      await settled(page);
      expect(await splitWords(page, 'h1.hero'), term).toEqual([]);
      expect(await overflowing(page), term).toEqual([]);
    }
  }
);

test(
  'on the study card a word that does not fit moves whole to the next line, and a long word makes the expression smaller (R61)',
  { tag: '@regression' },
  async ({ page }) => {
    await signIn(page, uniqueEmail('layout-card-words'));
    // The first four were split on an iPhone as "some-one", "com-ing", "dif-fer" and "dev-il’s"
    const terms = [
      'give someone a heads-up',
      'I see where you’re coming from',
      'I beg to differ',
      'to play devil’s advocate',
      'an unprecedented situation'
    ];
    const long = 'an unprecedented situation';
    for (const term of terms) await addExpression(page, term, 'A meaning for the back of the card');
    await page.goto('/');
    const hero = page.locator('article.card .hero');
    const seen: string[] = [];
    for (let shown = 0; shown < terms.length; shown++) {
      if (seen.length) await expect(hero).not.toHaveText(seen.at(-1)!);
      await cardAtRest(page);
      const term = (await hero.textContent())!.trim();
      expect(terms).toContain(term.replaceAll('‑', '-'));
      // 320 pt is the smallest phone; 393 pt is the iPhone the hyphens were seen on
      for (const width of [320, 393]) {
        await page.setViewportSize({ width, height: 700 });
        // Fitting runs on the next frame after the resize notification.
        await settled(page);
        const where = `"${term}" at ${width} pt`;
        expect(await splitWords(page, 'article.card .hero'), where).toEqual([]);
        expect((await lineBreaks(page, 'article.card')).hyphenated, where).toEqual([]);
        expect(await hero.evaluate((el) => el.scrollWidth <= el.clientWidth), where).toBe(true);
        const fit = await hero.evaluate((el) => Number(el.style.getPropertyValue('--fit') || 1));
        if (term === long) expect(fit, where).toBeLessThan(1);
        else if (width === 393) expect(fit, where).toBe(1);
      }
      seen.push(term);
      // Hiding is the quickest way to the next card: it asks first, and gives no rating
      await page.getByRole('button', { name: 'Hide card' }).click();
      await page.locator('dialog[open] .btn-primary').click();
    }
    expect(seen.map((t) => t.replaceAll('‑', '-')).sort()).toEqual([...terms].sort());
  }
);

test(
  'with 130% text in Portuguese the swipe guide puts the rating under the side instead of breaking “Deslizar” (R62)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await useInterface(page, 'Português', 'pt-BR');
    await page.goto('/settings/swipe-guide');
    await page.waitForSelector('.screen .rows .row');
    await page.evaluate(() => (document.documentElement.style.zoom = '1.3'));
    await wait(350);
    await expect(page.locator('.rows .row .grow').first()).toContainText('Deslizar');
    expect(await brokenWords(page)).toEqual([]);
  }
);

/** Vertical distance between the middle of an icon and the middle of the text beside it, in CSS pixels */
async function offCentre(page: Page, icon: string, text: string): Promise<number> {
  return page.evaluate(
    ({ iconSel, textSel }) => {
      const svg = document.querySelector(iconSel)!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(textSel)!);
      const line = range.getClientRects()[0]!;
      return Math.abs(svg.top + svg.height / 2 - (line.top + line.height / 2));
    },
    { iconSel: icon, textSel: text }
  );
}

test(
  'checkmarks and plus signs sit in the middle of the row text beside them (R29)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/appearance');
    await page.waitForSelector('[aria-checked=true] .tick svg');
    expect(await offCentre(page, '[aria-checked=true] .tick svg', '[aria-checked=true] .grow')).toBeLessThan(1);
    await page.goto('/library/new');
    await page.waitForSelector('.add-row .plus svg');
    expect(await offCentre(page, '.add-row .plus svg', '.add-row .grow')).toBeLessThan(1);
  }
);

/**
 * How far the centre of mass of the play triangle in each circle matching `circles` sits from the circle's middle, in
 * CSS pixels. The triangle is filled again from its own path in a canvas, so this is where its weight is, as the eye
 * judges it, not the middle of its box (decision 0097).
 */
async function playOffCentre(page: Page, circles: string): Promise<{ x: number; y: number }[]> {
  return page.evaluate((sel) => {
    const SCALE = 40;
    return [...document.querySelectorAll<HTMLElement>(sel)].map((circle) => {
      const svg = circle.querySelector('svg')!;
      const box = svg.viewBox.baseVal;
      const canvas = document.createElement('canvas');
      canvas.width = box.width * SCALE;
      canvas.height = box.height * SCALE;
      const context = canvas.getContext('2d')!;
      context.scale(SCALE, SCALE);
      context.translate(-box.x, -box.y);
      for (const path of svg.querySelectorAll('path')) context.fill(new Path2D(path.getAttribute('d')!));
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let mass = 0;
      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < data.length / 4; i++) {
        const alpha = data[i * 4 + 3]!;
        mass += alpha;
        sumX += alpha * ((i % canvas.width) + 0.5);
        sumY += alpha * (Math.floor(i / canvas.width) + 0.5);
      }
      const icon = svg.getBoundingClientRect();
      const round = circle.getBoundingClientRect();
      return {
        x: icon.left + ((sumX / mass / SCALE) * icon.width) / box.width - (round.left + round.width / 2),
        y: icon.top + ((sumY / mass / SCALE) * icon.height) / box.height - (round.top + round.height / 2)
      };
    });
  }, circles);
}

/** Every play triangle in `circles` (at least one) has its weight within a quarter of a pixel of the middle */
async function expectPlayCentred(page: Page, circles: string, where: string): Promise<void> {
  const offsets = await playOffCentre(page, circles);
  expect(offsets.length, `${where}: a play button`).toBeGreaterThan(0);
  for (const { x, y } of offsets) {
    expect(Math.abs(x), `${where}: ${x.toFixed(2)} px to the side`).toBeLessThan(0.25);
    expect(Math.abs(y), `${where}: ${y.toFixed(2)} px up or down`).toBeLessThan(0.25);
  }
}

test(
  'every play triangle looks centred in its circle: its weight sits on the middle, not pushed to the right (R102)',
  { tag: '@regression' },
  async ({ page }) => {
    // The welcome's card to try
    await page.goto('/');
    await page.waitForURL('**/welcome');
    await page.locator('.welcome .play').waitFor();
    await expectPlayCentred(page, '.welcome .audio[aria-pressed=false] .play', 'welcome');
    // The study card, and the sample in Pronunciation: the expression's big button and the small ones beside the
    // meaning and the example
    await signIn(page, uniqueEmail('layout-play'));
    await page.locator('article.card .audio .play').waitFor();
    await expectPlayCentred(page, 'article.card .audio[aria-pressed=false] .play', 'study card');
    await page.goto('/settings/pronunciation');
    await page.locator('.screen .mini .disc').first().waitFor();
    await expectPlayCentred(page, '.screen .audio[aria-pressed=false] .play', 'pronunciation');
    await expectPlayCentred(page, '.screen .mini[aria-pressed=false] .disc', 'meaning and example');
    // Listen's player, paused
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    await page.reload();
    await openTab(page, 'Listen');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await expectPlayCentred(page, '.transport .main', 'Listen');
  }
);

/** Listen in Portuguese, with five missed expressions to play, at the size given */
async function openListenIn(page: Page, email: string, size: { width: number; height: number }): Promise<void> {
  await signIn(page, uniqueEmail(email));
  await saveMisses(page, (await recordedCards(page)).slice(0, 5));
  await useInterface(page, 'Português', 'pt-BR');
  await page.setViewportSize(size);
  await page.goto('/listen');
  await page.locator('.transport .main:enabled').waitFor();
}

test(
  'Listen fits a 320 pt phone with 130% text in Portuguese, before and after Play: Previous, Play and Next stay whole on the screen (R148)',
  { tag: '@regression' },
  async ({ page }) => {
    // The audit's phone: 320 × 568 with the browser's zoom at 130%
    await openListenIn(page, 'layout-listen-zoom', { width: 320, height: 568 });
    await page.evaluate(() => (document.documentElement.style.zoom = '1.3'));
    await settled(page);
    await page.locator('.transport .side:last-child').click();
    for (const state of ['before Play', 'playing']) {
      await settled(page);
      expect(await overflowing(page), state).toEqual([]);
      for (const control of ['.transport .side:first-child', '.transport .main', '.transport .side:last-child'])
        expect(await tappable(page, control), `${state} ${control}`).toBe(true);
      if (state === 'playing') break;
      await page.locator('.transport .main').click();
      await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
    }
  }
);

test(
  'the player’s options show every choice whole the first time they open, in each language Listen speaks (R147)',
  { tag: '@regression' },
  async ({ page }) => {
    // The sheet's choices were sized while it was closed, with no width: "Mais difíceis an…" at 390 pt
    await openListenIn(page, 'layout-listen-sheet', { width: 390, height: 844 });
    // French has no narration yet, so Listen does not play in it
    for (const [language, code] of LANGUAGES.filter(([, c]) => c !== 'fr')) {
      await useInterface(page, language, code);
      await page.goto('/listen');
      await page.locator('.transport .main:enabled').waitFor();
      await page.locator('.options .chip').first().click();
      await expect(page.locator('dialog[open] [role=menuitemradio]').first()).toBeVisible();
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('dialog[open] [role=menuitemradio]')]
          .filter((label) => label.scrollWidth > label.clientWidth + 1)
          .map((label) => label.firstChild?.textContent)
      );
      expect(cut, code).toEqual([]);
    }
  }
);

test(
  'a dot between facts has a space on each side and never starts a line (R30)',
  { tag: '@regression' },
  async ({ page }) => {
    await signIn(page, uniqueEmail('layout-dots'));
    const ids = await seedDemoHistory(page);
    const spaced = /^[^·]*(\S · \S[^·]*)*$/;
    await page.goto(`/library/${ids.star}`);
    await expect(page.locator('.meta')).toContainText('·');
    expect(await page.locator('.meta').textContent()).toMatch(spaced);
    await page.goto('/progress');
    await page.getByRole('radio', { name: 'Today' }).click();
    const recall = page.locator('.metric', { has: page.getByText('Recall retention', { exact: true }) });
    await expect(recall.locator('.m-sub').first()).toContainText('·');
    expect(await recall.locator('.m-sub').first().textContent()).toMatch(spaced);
  }
);

test(
  'a long email address breaks after its @, never inside the domain (R31)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const email = uniqueEmail('a much longer address than most people have');
    await page.goto('/sign-in');
    await toCodeSignIn(page);
    await page.fill('#email', email);
    await page.click('button[type=submit]');
    await page.waitForURL('**/sign-in/code');
    await expect(page.locator('.screen-lead strong')).toHaveText(email);
    const domainTops = await page.locator('.screen-lead strong').evaluate((el) => {
      const text = el.textContent ?? '';
      const tops = new Set<number>();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let offset = 0;
      const at = text.lastIndexOf('@');
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const value = node.textContent ?? '';
        for (let i = 0; i < value.length; i++) {
          if (offset + i <= at) continue;
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const r = range.getClientRects()[0];
          if (r) tops.add(Math.round(r.top));
        }
        offset += value.length;
      }
      return tops.size;
    });
    expect(domainTops).toBe(1);
  }
);

for (const width of [320, 390])
  test(`at ${width} pt both ratings keep their names on one line in every language`, async ({ learner: { page } }) => {
    await page.setViewportSize({ width, height: 700 });
    for (const [name, code] of [
      ['English', 'en'],
      ['Português', 'pt-BR'],
      ['Español', 'es'],
      ['Français', 'fr']
    ] as const) {
      await useInterface(page, name, code);
      await page.goto('/');
      await showMeaning(page);
      await page.waitForFunction(() => !document.querySelector('.card-copy'));
      const names = await page.locator('.rating .swipe-name').evaluateAll((els) =>
        els.map((el) => {
          const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
          return {
            text: el.textContent,
            whole: el.scrollWidth <= el.clientWidth,
            oneLine: el.getBoundingClientRect().height < lineHeight * 1.5,
            sizePx: parseFloat(getComputedStyle(el).fontSize)
          };
        })
      );
      expect(names, code).toHaveLength(2);
      for (const n of names) {
        expect(n.whole && n.oneLine, `${code} "${n.text}"`).toBe(true);
        // Never smaller than 80% of the 20 px names, so they stay easy to read
        expect(n.sizePx, `${code} "${n.text}"`).toBeGreaterThanOrEqual(16);
      }
      // Both names share one size
      expect(new Set(names.map((n) => n.sizePx)).size, code).toBe(1);
    }
  });

/**
 * What is wrong with the wide buttons on screen: words on more lines than allowed, words that reach into the button's
 * padding, or an icon squeezed below its size
 */
async function buttonFaults(page: Page, maxLines: number): Promise<string[]> {
  return page.locator('.screen .btn-primary, .screen .btn-secondary').evaluateAll((buttons, max) => {
    const out: string[] = [];
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      if (!box.width) continue;
      const name = button.textContent?.trim();
      const lines = new Set<number>();
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width < 1) continue;
          lines.add(Math.round(r.top));
          if (r.left < box.left + 16 || r.right > box.right - 16 || r.top < box.top + 6 || r.bottom > box.bottom - 6)
            out.push(`"${name}" reaches the edge of its button`);
        }
      }
      if (lines.size > max) out.push(`"${name}" takes ${lines.size} lines`);
      for (const icon of button.querySelectorAll('svg'))
        if (icon.getBoundingClientRect().width < Number(icon.getAttribute('width')) - 0.5)
          out.push(`the icon of "${name}" is squeezed`);
    }
    return [...new Set(out)];
  }, maxLines);
}

test(
  'a wide button keeps its words on one line at 375 pt in every language, at 320 pt two lines at most, clear of its edges and with its icon whole (R47)',
  { tag: '@regression' },
  async ({ page }) => {
    await signIn(page, uniqueEmail('layout-buttons'));
    for (const [language, code] of LANGUAGES) {
      if (code !== 'en') await useInterface(page, language, code);
      for (const path of ['/settings/downloads', '/settings/account']) {
        await page.goto(path);
        // Save now only becomes primary for pending manual changes (0162).
        await page.waitForSelector(
          path === '/settings/account' ? '.screen .btn-secondary.restore' : '.screen .btn-primary'
        );
        for (const [width, lines] of [
          [375, 1],
          [320, 2]
        ] as const) {
          await page.setViewportSize({ width, height: 700 });
          await wait(350);
          expect(await buttonFaults(page, lines), `${code} ${path} at ${width} pt`).toEqual([]);
        }
      }
    }
  }
);

test(
  'the Safari steps, whole words and the arrow fit in every language (R221)',
  { tag: '@regression' },
  async ({ browser }) => {
    const safari = (version: string) =>
      `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`;
    for (const [, code] of LANGUAGES) {
      for (const version of ['27.0', '26.0', '18.1']) {
        // 393 x 659: what is left of an iPhone 15 Pro under Safari's bars, where the whole sheet shows without scrolling
        const context = await browser.newContext({
          viewport: { width: 393, height: 659 },
          locale: code,
          userAgent: safari(version)
        });
        const page = await context.newPage();
        await page.goto('/');
        await page.waitForURL('**/welcome');
        await page.locator('.welcome .btn-primary').click();
        const sheet = page.locator('dialog[open]');
        await sheet.locator('.pointer').waitFor();
        await wait(450);
        const where = `${code} Safari ${version}`;
        expect(
          (await lineBreaks(page, 'dialog[open]')).broken.filter((b) => b.fits).map((b) => b.word),
          where
        ).toEqual([]);
        expect(
          await sheet.locator('.panel').evaluate((panel) => panel.scrollHeight > panel.clientHeight),
          `${where}: the sheet needs scrolling`
        ).toBe(false);
        // The sheet scrolls inside its content. The panel can fit while the arrow is clipped (0196).
        expect(
          await sheet.locator('.content').evaluate((content) => content.scrollHeight - content.clientHeight),
          where
        ).toBe(0);
        await expect(sheet.locator('.close'), where).toBeInViewport({ ratio: 1 });
        await expect(sheet.locator('.pointer svg'), `${where}: the arrow`).toBeInViewport({ ratio: 1 });
        await context.close();
      }
    }
  }
);

test('the welcome fits a 320 pt screen in every language: nothing cut off, no word broken, buttons whole', async ({
  browser
}) => {
  /** Safari on an iPhone: the welcome's longest buttons (Add to Home Screen, Continue in Safari) */
  const iphoneSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
  for (const [, code] of LANGUAGES) {
    for (const userAgent of [undefined, iphoneSafari]) {
      const context = await browser.newContext({ viewport: { width: 320, height: 568 }, locale: code, userAgent });
      const welcome = await context.newPage();
      await welcome.goto('/');
      await welcome.waitForURL('**/welcome');
      await welcome.locator('.welcome .btn-primary').waitFor();
      await wait(350);
      const where = `${code} welcome${userAgent ? ' in Safari on an iPhone' : ''}`;
      expect(await cutOff(welcome), where).toEqual([]);
      expect(await brokenWords(welcome), where).toEqual([]);
      expect(await buttonFaults(welcome, 2), where).toEqual([]);
      await context.close();
    }
  }
});

test(
  'compounds fit as whole words across the catalog and all four sets of screen titles (R176)',
  { tag: ['@regression', '@catalog'] },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(page, uniqueEmail('layout-compounds'));
    await page.goto('/library/en-311c5eb23803473d');
    const hero = page.locator('h1.hero');
    await expect(hero).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await splitWords(page, 'h1.hero')).toEqual([]);
    await page.evaluate(() => document.documentElement.style.setProperty('--fs-screen', '80px'));
    await settled(page);
    await expect.poll(() => splitWords(page, 'h1.hero')).toEqual([]);
    await expect(hero).toHaveText('pressure‑test');
    expect(await hero.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    // Include the whole dictionaries so a new title cannot be left off the list.
    const strings = [en, fr, es, pt].flatMap((copy) => Object.values(copy));
    const failures = await page.evaluate(async (labels) => {
      const manifest = await (
        await fetch(document.querySelector<HTMLMetaElement>('meta[name=fluent-release-manifest]')!.content)
      ).json();
      const catalog = await (await fetch(manifest.content.catalog)).json();
      const expressions = (catalog.cards as { t: string; m: string; x: string }[]).flatMap((c) => [c.t, c.m, c.x]);
      for (const language of ['pt-BR', 'es', 'fr']) {
        const shard = await (await fetch(manifest.content.locales[language])).json();
        const translations = Object.values(shard.entries) as [string, string][];
        if (translations.length !== catalog.cards.length) throw new Error('Incomplete catalog for ' + language);
        expressions.push(...translations.flat());
      }
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;visibility:hidden;width:260px;font:20px monospace;top:0';
      document.querySelector('#app')!.append(probe);
      // Check every distinct word in a narrow line with just enough space for its first half.
      const words = new Set(
        [...expressions, ...labels, 'rendez‐vous', 'sous-traitant', 'one-on-one'].flatMap(
          (s) => s.match(/[\p{L}\p{M}\p{N}]+(?:[-‐‑][\p{L}\p{M}\p{N}]+)*/gu) ?? []
        )
      );
      const bad: string[] = [];
      for (const word of words) {
        const row = document.createElement('div');
        row.style.width = Array.from(word).length + 1 + 'ch';
        row.textContent = 'a ' + word;
        probe.append(row);
      }
      await new Promise(requestAnimationFrame);
      for (const row of probe.children) {
        const r = document.createRange();
        r.setStart(row.firstChild!, 2);
        r.setEnd(row.firstChild!, row.textContent!.length);
        const rects = Array.from(r.getClientRects());
        if (new Set(rects.map((b) => Math.round(b.top))).size > 1 || row.scrollWidth > row.clientWidth)
          bad.push(row.textContent!);
      }
      probe.remove();
      return bad.slice(0, 10);
    }, strings);
    expect(failures).toEqual([]);
  }
);

test(
  'a long word in a meaning or an example gets smaller and leaves its play button in place (R588)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    await turnOnTranslationAssistance(page, 'pt-BR');
    for (const [width, zoom] of [
      [320, 1],
      [390, 1.3]
    ] as const) {
      await page.setViewportSize({ width, height: 640 });
      for (const path of ['/', '/library/en-c8c1d055705f8a95']) {
        await page.goto(path);
        if (path === '/') await showMeaning(page);
        await page.evaluate((z) => (document.documentElement.style.zoom = String(z)), zoom);
        const where = `${path} at ${width} pt, ${zoom * 100}% text`;
        /** The right edge of every play button beside a text, with `word` in each text */
        const edges = async (word: string) => {
          await page.evaluate((word) => {
            for (const text of document.querySelectorAll<HTMLElement>('.explanation p:has(+ .mini)'))
              text.textContent = `Uma ${word} aqui`;
          }, word);
          await settled(page);
          expect(await splitWords(page, '.explanation p:has(+ .mini)'), `${where}: ${word}`).toEqual([]);
          return page
            .locator('.explanation p + .mini')
            .evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().right)));
        };
        const usual = await edges('ideia');
        expect(usual.length, where).toBeGreaterThan(1);
        for (const word of ['responsabilidade', 'antecipadamente', 'desproporcionalmente'])
          expect(await edges(word), `${where}: ${word}`).toEqual(usual);
      }
    }
  }
);

test(
  'long catalog words still fit a whole line at double text size (R240)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/library/en-c8c1d055705f8a95');
    const hero = page.locator('h1.hero');
    await expect(hero).toContainText('back‑of‑the‑envelope');
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await settled(page);
    expect(await splitWords(page, 'h1.hero')).toEqual([]);
    expect(await hero.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.evaluate(() => {
      for (const word of [
        'temperature-controlled',
        'mercadoria-ao-operador',
        'desproporcionadamente',
        'décrochage-raccrochage'
      ]) {
        const p = document.createElement('p');
        p.className = 'reading-test';
        p.style.cssText = 'position:fixed;top:0;width:200px;font-size:2rem';
        p.textContent = 'a ' + word;
        document.querySelector('#app')!.append(p);
      }
    });
    await settled(page);
    expect(await splitWords(page, '.reading-test')).toEqual([]);
    expect(
      await page.locator('.reading-test').evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth))
    ).toBe(true);
  }
);

test(
  'long words stay whole when the measured line rounds to the nearest pixel (R263)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/library/en-c8c1d055705f8a95');
    await expect(page.locator('h1.hero')).toContainText('back‑of‑the‑envelope');
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '32px';
      await document.fonts.load('64px "Inter Variable"');
      for (const word of ['desproporcionadamente', 'décrochage-raccrochage']) {
        for (const width of [196, 197.75, 202, 204]) {
          const p = document.createElement('p');
          p.className = 'rounding-test';
          p.style.cssText = `position:fixed;top:0;width:${width}px;font:2rem "Inter Variable"`;
          p.textContent = 'a ' + word;
          document.querySelector('#app')!.append(p);
        }
      }
    });
    await settled(page);
    expect(await splitWords(page, '.rounding-test')).toEqual([]);
    expect(
      await page.locator('.rounding-test').evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth))
    ).toBe(true);
  }
);

test('the French tab names fit at double text on a narrow phone (R180)', { tag: '@regression' }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await signIn(page, uniqueEmail('layout-tab-words'));
  await useInterface(page, 'Français', 'fr');
  await page.goto('/listen');
  const names = page.locator('.tabs .name');
  await expect(names).toHaveCount(5);
  await page.evaluate(() => document.documentElement.style.setProperty('--fs-tab', '22px'));
  await expect
    .poll(() =>
      names.evaluateAll((items) => items.every((item) => item.scrollWidth <= item.parentElement!.clientWidth))
    )
    .toBe(true);
});

test(
  'changing system type refits without navigation and keeps every control reachable (R184)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings/account');
    const body = page.locator('.body').first();
    const size = () => body.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const original = await size();
    for (const z of [1.3, 2, 3, 1]) {
      await page.evaluate((z) => (document.documentElement.style.fontSize = 16 * z + 'px'), z);
      await expect.poll(size, { timeout: 2000 }).toBeCloseTo(original * z, 1);
      await settled(page);
      expect(await cutOff(page)).toEqual([]);
      expect(await overflowing(page)).toEqual([]);
    }
  }
);

test(
  'the account explanation keeps triple size with the bundled font on a narrow phone (R262)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings/account');
    const body = page.locator('.body').first();
    await body.waitFor();
    await page.evaluate(async () => {
      document.documentElement.style.setProperty('--text-unit', '3px');
      document.documentElement.style.setProperty('--font', '"Inter Variable", sans-serif');
      await document.fonts.load('60px "Inter Variable"');
      document.documentElement.style.fontSize = '48px';
    });
    await settled(page);
    await expect(body).toHaveCSS('font-size', '51px');
    expect(await splitWords(page, '.body')).toEqual([]);
    expect(await overflowing(page)).toEqual([]);
  }
);

for (const [language, code] of LANGUAGES) {
  test('every screen reflows at 200% and 300% in ' + language, async ({ learner: { page } }) => {
    if (code !== 'en') await useInterface(page, language, code);
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of [...SCREENS, '/settings/listen', '/listen']) {
      await page.goto(path);
      await screenLoaded(page);
      for (const factor of [2, 3]) {
        await page.evaluate((z) => (document.documentElement.style.fontSize = z * 16 + 'px'), factor);
        await page.evaluate(() => document.fonts.ready);
        await settled(page);
        const label = path + ' ' + factor;
        expect(await overflowing(page), label).toEqual([]);
        expect(await cutOff(page), label).toEqual([]);
        expect(
          await page
            .locator('.screen .scroll,.screen .surface,.screen .card,.tabs .name')
            .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 2).map((el) => el.className)),
          label
        ).toEqual([]);
      }
    }
  });
}

test(
  'at double zoom the card opens on the expression with all four actions reachable on either face (R185)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await cardAtRest(page);
    await page.evaluate(() => (document.documentElement.style.zoom = '2'));
    const card = page.locator('article.card');
    await expect(card.locator('.hero')).toBeInViewport({ timeout: 2500 });
    for (const side of ['.hero', '.meaning']) {
      if (side === '.meaning') await page.keyboard.press('Space');
      await settled(page);
      await expect(card.locator(side)).toBeInViewport();
      const actions = card.locator('.pad button');
      await expect(actions).toHaveCount(4);
      for (const button of await actions.all()) {
        await button.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(button).toBeInViewport();
        expect(await button.evaluate((e) => Math.min(e.clientWidth, e.clientHeight))).toBeGreaterThanOrEqual(44);
      }
    }
  }
);

test(
  'large type keeps complete counts and the restore action inside their controls (R196)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedDemoHistory(page);
    await page.reload();
    await page.locator('.tally').first().waitFor();
    const scale = async (z: number) => {
      await page.evaluate((z) => (document.documentElement.style.fontSize = z * 16 + 'px'), z);
      await settled(page);
    };
    for (const z of [2, 3]) {
      await scale(z);
      expect(
        await page.locator('.count .tally').evaluateAll((items) =>
          items.every((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth + 1;
          })
        )
      ).toBe(true);
    }
    await page.goto('/settings/account');
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await expect(page.getByRole('alert')).toBeVisible();
    for (const z of [2, 3]) {
      await scale(z);
      expect(await page.locator('button.restore').evaluate((b) => b.scrollHeight <= b.clientHeight + 1)).toBe(true);
    }
  }
);

test(
  'a short card can switch scrolling areas and still reset after Undo (R197)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    // Double text on the smallest phone. With an expression of several lines the front scrolls whole, buttons and all.
    // Its back has no heading, so it scrolls above the buttons.
    await page.setViewportSize({ width: 320, height: 480 });
    await seedDemoHistory(page, { starTerm: 'in the same breath' });
    await page.reload();
    const card = page.locator('article.card');
    await expect(card.locator('.hero')).toHaveText('in the same breath');
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    const reading = card.locator('.reading');
    const scrolledToEnd = (area: Locator) =>
      area.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop > 0;
      });
    const atTop = () => card.evaluate((el) => el.scrollTop === 0 && el.querySelector('.reading')!.scrollTop === 0);

    await expect(card).toHaveClass(/together/);
    expect(await scrolledToEnd(card)).toBe(true);
    await page.keyboard.press('Space');
    await expect(card).toHaveAttribute('data-face', 'answer');
    await expect(card).not.toHaveClass(/together/);
    await expect.poll(atTop).toBe(true);
    expect(await scrolledToEnd(reading)).toBe(true);
    await page.keyboard.press('2');
    await expect(card).toHaveAttribute('data-face', 'question');
    await expect.poll(atTop).toBe(true);
    await page.keyboard.press('z');
    await expect(card.locator('.meaning')).toBeVisible();
    await expect(card).not.toHaveClass(/together/);
    await expect.poll(atTop).toBe(true);
  }
);

test(
  'a completed download keeps its percentage and status in view at 300% (R198)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await useInterface(page, 'Português', 'pt-BR');
    await page.goto('/settings/downloads');
    const complete = page.locator('p.state');
    const start = page.locator('.screen .btn-primary');
    await expect(start.or(complete)).toBeVisible();
    if (await start.isVisible()) await start.click();
    await expect(complete).toBeVisible({ timeout: 20000 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '48px'));
    await settled(page);
    expect(await complete.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    expect(
      await page.locator('.pct').evaluate((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        return range.getClientRects().length === 1 && e.scrollWidth <= e.clientWidth + 1;
      })
    ).toBe(true);
  }
);

test(
  'a type change refits the tabs before the next paint (R201)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings');
    await expect(page.locator('.tabs .name')).toHaveCount(5);
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    const fits = await page.evaluate(async () => {
      const root = document.documentElement;
      root.style.fontSize = '48px';
      // Let the browser deliver the style mutation. The next paint must already have the new layout.
      await Promise.resolve();
      return (
        root.hasAttribute('data-large-text') &&
        Array.from(document.querySelectorAll('.tabs .name')).every((name) => name.scrollWidth <= name.clientWidth + 1)
      );
    });
    expect(fits).toBe(true);
  }
);

test(
  'a long expression and its audio stay inside the card when text grows on a narrow phone (R413)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    await page.setViewportSize({ width: 320, height: 568 });
    const card = page.locator('article.card');
    for (const [id, term] of [
      ['en-fac581e4a4cd1141', 'make a virtue of necessity'],
      ['en-317bf2c3895d29c2', 'disabuse']
    ] as const) {
      await planOnly(page, id);
      await page.reload();
      await expect(card.locator('.hero')).toHaveText(term);
      await cardAtRest(page);
      for (const size of [32, 48, 16]) {
        await page.evaluate((size) => (document.documentElement.style.fontSize = size + 'px'), size);
        await settled(page);
        expect(await overflowing(page), term + ' at ' + size + 'px').toEqual([]);
        expect(await card.locator('.reading').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        expect(await splitWords(page, 'article.card .hero')).toEqual([]);
      }
    }
  }
);

test(
  'a large expression opens clear of the fade and adjacent tab names stay apart (R202)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedDemoHistory(page, { starTerm: 'in the same breath' });
    await page.reload();
    await cardAtRest(page);
    const hero = page.locator('article.card .hero');
    await expect(hero).toHaveText('in the same breath');
    await expect(page.locator('.tabs .name')).toHaveCount(5);
    await page.evaluate(() => document.fonts.ready);
    for (const size of [32, 48]) {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size + 'px'), size);
      // The reading area changes in the frame after the resize notice (R197).
      await expect(page.locator('article.card')).toHaveClass(/together/);
      await settled(page);
      const clear = await hero.evaluate((el) => {
        const area = el.closest('.card.together') ?? el.closest('.reading')!;
        const room = area.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
        return room >= (getComputedStyle(area).maskImage === 'none' ? 0 : 22);
      });
      expect.soft(clear).toBe(true);
      const gap = await page.locator('.tabs .name').evaluateAll((items) => {
        const rects = items.map((item) => item.getBoundingClientRect());
        return Math.min(...rects.slice(1).map((rect, i) => rect.left - rects[i]!.right));
      });
      expect.soft(gap).toBeGreaterThanOrEqual(4);
    }
  }
);

test(
  'a sheet without a button to leave by has a Close button, and its handle drags it down to close; a short pull settles it back (R157)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings');
    const open = async () => {
      await page.locator('.colophon button.quiet').click();
      await page.locator('dialog[open] .sheet-title').waitFor();
      await settled(page);
    };
    const sheet = page.locator('dialog[open]');
    await open();
    const close = sheet.getByRole('button', { name: 'Close' });
    const box = (await close.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(sheet).toHaveCount(0);

    const drag = async (dy: number) => {
      const handle = (await sheet.locator('.grab').boundingBox())!;
      const x = handle.x + handle.width / 2;
      const y = handle.y + handle.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let step = 1; step <= 8; step++) await page.mouse.move(x, y + (dy * step) / 8);
      await page.mouse.up();
      await wait(450);
    };
    await open();
    await drag(20);
    await expect(sheet, 'a short pull leaves it open').toHaveCount(1);
    await expect(sheet.locator('.panel')).toHaveCSS('transform', /matrix\(1, 0, 0, 1, 0, 0\)|none/);
    await drag(260);
    await expect(sheet, 'a long pull closes it').toHaveCount(0);
  }
);

test(
  'English text is marked as English beside a Portuguese interface: Library meanings, the expression page and the pronunciation preview (R158)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await useInterface(page, 'Português', 'pt-BR');
    await page.goto('/settings/explanations');
    await page.getByRole('radio', { name: /English|Inglês/ }).click();
    await page.goto('/library');
    const meaning = page.locator('.screen .vlist .meaning').first();
    await expect(meaning).toHaveAttribute('lang', 'en');
    await page.locator('.screen .vlist button.entry').first().click();
    await expect(page.locator('.layer:not(.under) p.meaning')).toHaveAttribute('lang', 'en');
    await page.goto('/settings/pronunciation');
    await expect(page.locator('.screen .playable .meaning')).toHaveAttribute('lang', 'en');
  }
);

test(
  'a group of choices is one Tab stop and the arrow keys move through it, choosing as they go; Reminders only moves until Space chooses (R159)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/appearance');
    const radios = page.locator('.screen [role=radiogroup]').first().getByRole('radio');
    await expect(radios.first()).toBeVisible();
    const chosen = async () =>
      radios.evaluateAll((all) => all.findIndex((r) => r.getAttribute('aria-checked') === 'true'));
    const start = await chosen();
    expect(await radios.evaluateAll((all) => all.filter((r) => (r as HTMLElement).tabIndex === 0).length)).toBe(1);
    await radios.nth(start).focus();
    await page.keyboard.press('ArrowDown');
    const count = await radios.count();
    await expect.poll(chosen).toBe((start + 1) % count);
    await expect(radios.nth((start + 1) % count)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect.poll(chosen).toBe(start);

    // A segmented control: the playback speed
    await page.goto('/settings/pronunciation');
    const period = page.locator('.screen .seg [role=radio]');
    await period.first().waitFor();
    const from = await period.evaluateAll((all) => all.findIndex((r) => r.getAttribute('aria-checked') === 'true'));
    await period.nth(from).focus();
    await page.keyboard.press('ArrowRight');
    await expect(period.nth((from + 1) % 3)).toHaveAttribute('aria-checked', 'true');
    await expect(period.nth((from + 1) % 3)).toBeFocused();

    // Reminders asks the browser for permission, so the arrows only move the focus. Safari's test phone is an iPhone
    // tab, where Reminders first asks for the Home Screen: here it stands in for the installed app, which has Web Push.
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, get: () => true });
      const phone = window as unknown as { PushManager?: unknown; Notification?: unknown };
      phone.PushManager ??= class {};
      phone.Notification ??= class {
        static permission = 'default';
        static requestPermission = async () => 'default';
      };
    });
    await page.goto('/settings/reminders');
    const reminders = page.locator('.screen [role=radiogroup] [role=radio]');
    await reminders.first().waitFor();
    const off = await reminders.evaluateAll((all) => all.findIndex((r) => r.getAttribute('aria-checked') === 'true'));
    await reminders.nth(off).focus();
    await page.keyboard.press('ArrowDown');
    await expect(reminders.nth((off + 1) % (await reminders.count()))).toBeFocused();
    await expect(reminders.nth(off)).toHaveAttribute('aria-checked', 'true');
  }
);

test(
  'a bar with no title leaves the expression as the only page heading (R154)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/library');
    await page.locator('.screen .vlist button.entry').first().click();
    await page.waitForURL(/\/library\/.+/);
    await expect(page.locator('h1.hero.page')).toBeVisible();
    await expect(page.locator('.layer:not(.under) h1')).toHaveCount(1);
    await expect(page.locator('.layer:not(.under) h1')).not.toHaveText('');
  }
);

test(
  'invitation entry and refusal keep every word of the title whole at double text size (R234)',
  { tag: '@regression' },
  async ({ browser }) => {
    for (const [, locale] of LANGUAGES) {
      const page = await browser.newPage({ viewport: { width: 320, height: 568 }, locale });
      try {
        // An incomplete link opens the field so the person can enter their code.
        await page.goto('/invite#incomplete');
        const input = page.locator('form input');
        await input.waitFor();
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
        const fits = async () => {
          await page.evaluate(() => document.fonts.ready);
          await settled(page);
          expect(await splitWords(page, 'h1.screen-title'), locale).toEqual([]);
          expect(await page.locator('h1.screen-title').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        };
        await fits();
        await input.fill('000000000000');
        await page.locator('form .btn-primary').click();
        await page.locator('h1[tabindex="-1"]').waitFor();
        await fits();
      } finally {
        await page.close();
      }
    }
  }
);

test(
  'every sheet that asks a question is built the same: one title and text size, a switch for “Don’t ask me again”, answers across the whole width (R280)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const seen: { where: string; title: string; body: string | null; answers: number[]; width: number }[] = [];
    const look = async (where: string, switches: number) => {
      const sheet = page.locator('dialog[open]');
      await sheet.locator('.confirm').waitFor();
      await wait(450);
      const found = await sheet.evaluate((dialog) => {
        const size = (el: Element | null) => (el ? getComputedStyle(el).fontSize : null);
        const box = dialog.querySelector('.confirm')!.getBoundingClientRect();
        return {
          title: size(dialog.querySelector('.confirm .sheet-title'))!,
          body: size(dialog.querySelector('.confirm .body')),
          answers: [...dialog.querySelectorAll('.answers button')].map((b) =>
            Math.round(b.getBoundingClientRect().width)
          ),
          width: Math.round(box.width),
          checkboxes: dialog.querySelectorAll('input[type=checkbox]').length,
          switches: dialog.querySelectorAll('[role=switch]').length
        };
      });
      expect(found.title, `${where}: a sheet title`).not.toBeNull();
      expect(found.checkboxes, `${where}: a switch, not a web checkbox`).toBe(0);
      expect(found.switches, `${where}: the “Don’t ask me again” switch`).toBe(switches);
      seen.push({ where, ...found });
    };
    const leave = async () => {
      await page.keyboard.press('Escape');
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    };

    await page.getByRole('button', { name: 'Hide card' }).click();
    await look('Hide card', 1);
    await leave();

    await page.goto('/library/new');
    await page.fill('#term', 'hold the line');
    await page
      .locator('.nav')
      .filter({ hasText: /^Cancel$/ })
      .click();
    await look('Discard', 0);
    await leave();
    await page.getByRole('button', { name: 'Save' }).click();
    await look('Share with the editor', 1);
    await leave();

    await addExpression(page, 'ballpark figure', 'A rough estimate');
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.locator('dialog[open]').getByText('Delete expression').click();
    await look('Delete', 0);
    await leave();

    await page.goto('/settings/account');
    await page.locator('button.signout').click();
    await look('Sign out', 0);

    for (const one of seen) {
      expect(one.title, `${one.where}: title size`).toBe(seen[0]!.title);
      if (one.body) expect(one.body, `${one.where}: text size`).toBe(seen[0]!.body);
      for (const width of one.answers) expect(width, `${one.where}: an answer across the sheet`).toBe(one.width);
    }
  }
);

test(
  'a text button starts where the text above it does (R587)',
  { tag: '@regression' },
  async ({ learner: { page }, consoleErrors }) => {
    /** Where the first words of an element start, whatever room its box keeps around them */
    const start = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().left;
    };
    await page.route('**/api/v1/passkeys', (route) => route.fulfill({ status: 500, json: {} }));
    for (const [path, name, above] of [
      ['/settings/account', 'Sign out', page.getByText('Share usage statistics')],
      ['/settings/passkeys', 'Try again', page.getByRole('alert')]
    ] as const) {
      await page.goto(path);
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeVisible();
      expect(await button.evaluate(start), name).toBeCloseTo(await above.evaluate(start), 0);
    }
    // The browser reports the answer this test refused, and nothing else
    for (const error of consoleErrors.splice(0)) expect(error).toContain('500');
  }
);

test(
  'a switch lines up with its label and the explanation has the full column (R281)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.goto('/settings/account');
    const toggle = page.getByRole('switch').first();
    await toggle.waitFor();
    for (const [width, zoom] of [
      [390, 1],
      [320, 1],
      [320, 2],
      [440, 1]
    ] as const) {
      await page.setViewportSize({ width, height: 760 });
      await page.evaluate((z) => (document.documentElement.style.fontSize = z * 16 + 'px'), zoom);
      await settled(page);
      const rows = await page.locator('.row:has([role=switch])').evaluateAll((els) =>
        els.map((el) => {
          const label = el.querySelector('.grow')!.getBoundingClientRect();
          const note = el.querySelector('.caption')!;
          const hint = note.getBoundingClientRect();
          const button = el.querySelector('[role=switch]')!.getBoundingClientRect();
          const row = el.getBoundingClientRect();
          return {
            gap: hint.top - Math.max(label.bottom, button.bottom),
            offset: hint.left - row.left,
            lost: row.right - hint.right,
            center: Math.abs((label.top + label.bottom - button.top - button.bottom) / 2),
            size: parseFloat(getComputedStyle(note).fontSize)
          };
        })
      );
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(Math.abs(row.lost)).toBeLessThan(1);
        expect(Math.abs(row.offset)).toBeLessThan(1);
        expect(row.gap).toBeGreaterThanOrEqual(4);
        if (zoom === 1 && width >= 390) expect(row.center).toBeLessThan(1);
        expect(row.size).toBeGreaterThanOrEqual(16 * zoom);
      }
    }
    await expect(toggle).toHaveAccessibleDescription(en.saveAutomaticallyNote);
    await page.goto('/library/new');
    const privacy = page.getByRole('switch', { name: en.keepPrivate });
    await expect(privacy).toHaveAccessibleDescription(en.sharedWithEditor);
    await privacy.click();
    await expect(privacy).toHaveAccessibleDescription(en.savedOnDevice);
  }
);

test(
  'section titles, guidance and controls use the same column and type across screens (R282)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const sizes = new Set<string>();
    for (const path of ['appearance', 'downloads', 'listen', 'swipe-guide', 'account', 'study']) {
      await page.goto('/settings/' + path);
      await page.locator('.scroll h2').first().waitFor();
      await settled(page);
      const styles = await page.locator('.scroll h2, .scroll > p.caption, .scroll > p.body').evaluateAll((nodes) =>
        nodes.map((el) => {
          const parent = el.closest('.scroll')!;
          const start = parent.getBoundingClientRect().left + parseFloat(getComputedStyle(parent).paddingLeft);
          const s = getComputedStyle(el);
          return {
            name: el.textContent,
            offset: el.getBoundingClientRect().left - start,
            heading: el.matches('h2'),
            font: s.fontSize + ' ' + s.fontWeight + ' ' + s.letterSpacing,
            leading: parseFloat(s.lineHeight) / parseFloat(s.fontSize)
          };
        })
      );
      for (const item of styles) {
        expect.soft(Math.abs(item.offset), path + ' ' + item.name).toBeLessThan(1);
        if (item.heading) sizes.add(item.font);
        else expect.soft(item.leading, path + ' ' + item.name).toBeGreaterThanOrEqual(1.43);
      }
    }
    expect([...sizes]).toHaveLength(1);
  }
);

test(
  'suggestions leave a clear gap below the focused expression field (R283)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/library/new');
    const term = page.locator('#term');
    await term.fill('circle back');
    const heading = page.getByText(en.alreadyInFluent);
    await expect(heading).toBeVisible();
    for (const size of ['100%', '200%']) {
      await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
      await settled(page);
      await expect(term).toBeFocused();
      const bottom = await term.evaluate((el) => el.getBoundingClientRect().bottom);
      const top = await heading.evaluate((el) => el.getBoundingClientRect().top);
      expect(top - bottom).toBeGreaterThanOrEqual(8);
    }
  }
);

test(
  'Translate stays in reach at the end of a long example (R301)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    await turnOnTranslationAssistance(page, 'pt-BR');
    // Use the long example from the failed run in this phone's test plan.
    await planOnly(page, 'en-884df7d20868399b');
    await page.setViewportSize({ width: 390, height: 640 });
    await page.goto('/');
    await expect(page.locator('article.card .hero')).toHaveText('loom large');
    await page.evaluate(async () => {
      await document.fonts.load('20px "Inter Variable"');
      document.documentElement.style.setProperty('--font', '"Inter Variable"');
      document.documentElement.style.zoom = '1.3';
    });
    await settled(page);
    await showMeaning(page);
    const translate = page.locator('article.card button.translate');
    // At this reading width, the one-pixel word check briefly loses a line in WebKit (0300).
    await page.addStyleTag({ content: '.reading-inner > div {max-width:222.5px}' });
    await translate.scrollIntoViewIfNeeded();
    const before = await translate.boundingBox();

    for (const caption of ['Hide translation', 'Translate']) {
      await translate.click();
      await settled(page);
      await expect(translate).toHaveText(caption);
      expect((await translate.boundingBox())?.y).toBe(before?.y);
    }
  }
);

test(
  'Hide translation stays above the fade at double text size (R302)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await cardAtRest(page);
    await turnOnTranslationAssistance(page, 'pt-BR');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    await cardAtRest(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await settled(page);
    await showMeaning(page);
    const button = page.locator('article.card button.translate');
    await button.scrollIntoViewIfNeeded();
    const height = () => button.evaluate((b) => b.getBoundingClientRect().height);
    const before = await height();
    await button.tap();
    await settled(page);
    await expect(button).toHaveText('Hide translation');
    expect(await height()).toBe(before);
    expect(
      await button.evaluate(
        (b) => b.closest('.reading')!.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom
      )
    ).toBeGreaterThanOrEqual(22);
  }
);

test(
  'changing text size on the email and code screens keeps the name and headings whole (R319)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/sign-in');
    await toCodeSignIn(page);
    for (const field of ['#email', '.hidden-input']) {
      await expect(page.locator(field)).toBeAttached();
      await screenSettled(page);
      for (const z of [3, 2, 1]) {
        await page.evaluate((z) => {
          document.documentElement.style.fontSize = z * 100 + '%';
        }, z);
        await page.evaluate(() => document.fonts.ready);
        await settled(page);
        expect
          .soft(await page.locator('html').evaluate((el) => el.hasAttribute('data-large-text')), field + z)
          .toBe(z > 1);
        expect.soft(await splitWords(page, '.screen-title,.screen-lead,.brand'), field + z).toEqual([]);
        expect
          .soft(
            await page.locator('header .brand').evaluate((el) => {
              const name = el.getBoundingClientRect();
              const slot = el.parentElement!.getBoundingClientRect();
              return name.left >= slot.left - 1 && name.right <= slot.right + 1 && el.scrollWidth <= el.clientWidth + 1;
            }),
            field + z
          )
          .toBe(true);
      }
      if (field === '#email') {
        await page.locator(field).fill(uniqueEmail('large'));
        await page.locator('button[type=submit]').click();
        await page.waitForURL('**/sign-in/code');
      }
    }
  }
);

test(
  'the Google label leaves room for every line when system text grows (R320)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/sign-in');
    const label = page.locator('.google .btn-label');
    await expect(label).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const z of [1, 2, 3]) {
      await page.evaluate((z) => {
        document.documentElement.style.fontSize = z * 100 + '%';
      }, z);
      await settled(page);
      const result = await label.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = el.getBoundingClientRect();
        return [...range.getClientRects()].every((r) => r.top >= box.top - 1 && r.bottom <= box.bottom + 1);
      });
      expect.soft(result, z + 'x').toBe(true);
    }
  }
);

test(
  'long labels fit their rows and buttons at triple text in every language (R321)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await saveMisses(page, (await recordedCards(page)).slice(0, 5));
    for (const [name, code] of LANGUAGES) {
      await useInterface(page, name, code);
      for (const path of ['/settings', '/settings/topics', '/settings/account', '/listen']) {
        await page.goto(path);
        // French has no narration, so its screen offers English; in the others the player has Settings' long labels
        await page.waitForSelector(path === '/listen' ? '.foot .btn-primary, .transport .main:enabled' : '.screen');
        await screenLoaded(page);
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '300%';
        });
        await page.evaluate(() => document.fonts.ready);
        await settled(page);
        const controls = '.row .pair, .row > .grow, .account .state, .btn-label, .signout';
        expect.soft(await splitWords(page, controls), code + path).toEqual([]);
        expect.soft(await overflowing(page), code + path).toEqual([]);
      }
    }
  }
);

test(
  'Welcome enlarges the trial expression and title on short and tall phones (R322)',
  { tag: '@regression' },
  async ({ page }) => {
    await page.goto('/welcome');
    const headings = page.locator('.welcome .expression, .welcome h1');
    await expect(headings).toHaveCount(2);
    await page.evaluate(() => document.fonts.ready);
    const sizes = () => headings.evaluateAll((nodes) => nodes.map((el) => parseFloat(getComputedStyle(el).fontSize)));
    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 440, height: 956 }
    ]) {
      await page.setViewportSize(size);
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
      await settled(page);
      const base = await sizes();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await settled(page);
      const large = await sizes();
      large.forEach((v, i) => expect.soft(v, size.width + ' heading ' + i).toBeGreaterThan(base[i]!));
      expect(await splitWords(page, '.welcome .expression, .welcome h1')).toEqual([]);
      expect(await overflowing(page)).toEqual([]);
    }
  }
);

test.describe('sheets on a short phone with triple text', () => {
  test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  const enlarge = async (page: Page) => {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '300%';
    });
    await settled(page);
  };

  test(
    'reopening today’s plan starts at the title after reading the last line (R446)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await enlarge(page);
      const plan = page.getByRole('button', { name: /^Today’s plan:/ });
      const sheet = page.getByRole('dialog', { name: 'Today’s plan' });
      const content = sheet.locator('.content');
      await plan.tap();
      await sheet.locator('.sheet-body').last().scrollIntoViewIfNeeded();
      expect(await content.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await plan.tap();
      await settled(page);
      expect(await content.evaluate((el) => el.scrollTop)).toBe(0);
    }
  );

  test(
    'two wide initials stay inside the profile picture (R325)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await page.goto('/settings');
      await page.getByRole('button', { name: 'Edit profile picture' }).click();
      await page.locator('#initials').fill('WW');
      await enlarge(page);
      const preview = page.locator('dialog[open] .preview');
      await expect(preview).toHaveText('WW');
      expect(
        await preview.evaluate((el) => {
          const text = document.createRange();
          text.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          const r = text.getBoundingClientRect();
          return r.top >= box.top && r.left >= box.left && r.bottom <= box.bottom && r.right <= box.right;
        })
      ).toBe(true);
    }
  );

  test(
    'the listening list keeps its title, numbers and expressions whole (R326)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await saveMisses(page, await recordedCards(page));
      await page.goto('/listen');
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await page.getByRole('button', { name: 'Skip intro' }).click();
      await page.locator('.hero').waitFor();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await page.getByRole('button', { name: 'Listening list', exact: true }).click();
      const list = page.locator('dialog[open] .queue');
      await expect(list.locator('.n').nth(10)).toHaveText('11');
      await enlarge(page);
      expect.soft(await splitWords(page, 'dialog[open] .sheet-title, .queue .n, .queue .grow')).toEqual([]);
      const compound = list.getByRole('button', { name: /cutting.edge/i });
      await compound.click();
      await expect(page.locator('.hero')).toHaveText('cutting‑edge');
      await settled(page);
      expect(await splitWords(page, '.hero')).toEqual([]);
    }
  );

  test(
    'the French sign-out action fits inside the confirmation sheet (R327)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await useInterface(page, 'Français', 'fr');
      await page.goto('/settings/account');
      await page.locator('button.signout').click();
      const action = page.locator('dialog[open] .answers .btn-primary');
      await expect(action).toHaveText('Se déconnecter');
      await enlarge(page);
      await action.scrollIntoViewIfNeeded();
      expect.soft(await splitWords(page, 'dialog[open] .answers button')).toEqual([]);
      expect(
        await action.evaluate((el) => {
          const text = document.createRange();
          text.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          return [...text.getClientRects()].every((r) => r.left >= box.left && r.right <= box.right);
        })
      ).toBe(true);
    }
  );
});

test.describe('the label above the email field', () => {
  test.use({ locale: 'es', languages: ['es'], viewport: { width: 320, height: 568 } });
  test(
    'Correo electrónico stays whole at triple text without shrinking the input (R329)',
    { tag: '@regression' },
    async ({ page }) => {
      await page.goto('/sign-in/email');
      const label = page.locator('label[for=email]').filter({ hasText: 'Correo electrónico' });
      await expect(label).toHaveText('Correo electrónico');
      await page.evaluate(() => (document.documentElement.style.fontSize = '300%'));
      await page.evaluate(() => document.fonts.ready);
      await settled(page);
      const lines = await label.evaluate((el) => {
        const word = document.createRange();
        word.setStart(el.firstChild!, el.textContent!.indexOf('electrónico'));
        word.setEnd(el.firstChild!, el.textContent!.length);
        return new Set([...word.getClientRects()].filter((r) => r.width).map((r) => Math.round(r.top))).size;
      });
      expect(lines).toBe(1);
      expect(await page.locator('#email').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(
        40
      );
    }
  );
});

test(
  'the side buttons keep their arrows beside each whole label in all four languages (R330)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const custom of [false, true]) {
      if (custom) {
        await page.goto('/settings/swipe-guide');
        await page.locator('button.row').first().click();
        await page.locator('dialog[open] button[role=radio]').nth(3).click();
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
      }
      for (const [name, code] of LANGUAGES) {
        await useInterface(page, name, code);
        await page.goto('/');
        await cardAtRest(page);
        const buttons = page.locator('article.card .rating');
        await expect(buttons.first()).toHaveAttribute('aria-keyshortcuts', custom ? 'H' : '1');
        for (const scale of [1, 2, 3]) {
          await page.evaluate((n) => (document.documentElement.style.fontSize = n * 100 + '%'), scale);
          await page.evaluate(() => document.fonts.ready);
          await settled(page);
          const where = code + ' ' + scale + '× ' + (custom ? 'changed' : 'default');
          const faults = await buttons.evaluateAll((controls) => {
            const failures: string[] = [];
            for (const [index, control] of controls.entries()) {
              const icon = control.querySelector('svg')!;
              const arrow = icon.getBoundingClientRect();
              const label = control.querySelector('.swipe-name')!;
              const text = label.getBoundingClientRect();
              const box = control.getBoundingClientRect();
              if (
                arrow.width < 18 ||
                getComputedStyle(icon).visibility !== 'visible' ||
                (index === 0 ? arrow.right > text.left : arrow.left < text.right)
              )
                failures.push('arrow ' + label.textContent);
              if (
                text.left < box.left ||
                text.right > box.right ||
                label.scrollWidth > label.clientWidth ||
                parseFloat(getComputedStyle(label).fontSize) < 17
              )
                failures.push('name ' + label.textContent);
              if (Math.abs((text.top + text.bottom - arrow.top - arrow.bottom) / 2) > 1)
                failures.push('alignment ' + label.textContent);
            }
            return failures;
          });
          expect.soft(faults, where).toEqual([]);
          expect.soft(await splitWords(page, 'article.card .rating .swipe-name'), where).toEqual([]);
        }
      }
    }
  }
);

test.describe('a complete study round with large text', () => {
  test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  async function triple(page: Page) {
    await page.evaluate(() => (document.documentElement.style.fontSize = '300%'));
    await settled(page);
  }
  test(
    'the daily count stays clear of Undo at triple text (R443)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await useInterface(page, 'Español', 'es');
      await planOnly(page, 'en-d11e4750b6ffe034', 'en-2368a068696d5d3c');
      await page.goto('/');
      await cardAtRest(page);
      await triple(page);
      for (const text of ['1 de 2 tarjetas', '2 tarjetas hoy']) {
        await cardAtRest(page);
        await page.keyboard.press('2');
        const count = page.locator('button.count .plan');
        await expect(count).toHaveText(text);
        await cardAtRest(page);
        const notice = page.locator('.toast');
        await expect(notice.getByRole('button', { name: es.undo })).toBeVisible();
        await settled(page);
        // The second line used to lose the bottom of the j in tarjetas behind the notice.
        const bottom = await count.evaluate((el) => {
          const letters = document.createRange();
          letters.selectNodeContents(el);
          return Math.max(el.getBoundingClientRect().bottom, letters.getBoundingClientRect().bottom);
        });
        expect.soft((await notice.boundingBox())!.y - bottom, text).toBeGreaterThanOrEqual(4);
      }
    }
  );

  test(
    'the answer and Undo both stay inside the phone without a flight (R334)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      for (const [language, code] of LANGUAGES) {
        const labels = { en, 'pt-BR': pt, es, fr }[code];
        if (!labels.knewIt || !labels.undo) throw new Error(`Missing rating labels for ${language}`);
        if (code !== 'en') await useInterface(page, language, code);
        await page.goto('/');
        await cardAtRest(page);
        const hero = page.locator('article.card .hero');
        const before = await hero.textContent();
        await triple(page);
        await page.locator('article.card [aria-keyshortcuts="2"]').click();
        const notice = page.locator('.toast');
        await expect(notice.locator('span')).toHaveText(labels.knewIt);
        const undo = notice.getByRole('button', { name: labels.undo, exact: true });
        await expect(undo).toBeVisible();

        await expect(hero).not.toHaveText(before!);
        await cardAtRest(page);
        const box = (await notice.boundingBox())!;
        // Two boxes can fit while the letters of one paint on top of the other.
        const gap = await notice.evaluate((el) => {
          const result = document.createRange();
          result.selectNodeContents(el.querySelector('span')!);
          return el.querySelector('button')!.getBoundingClientRect().left - result.getBoundingClientRect().right;
        });
        expect.soft(gap, language).toBeGreaterThanOrEqual(6);
        expect
          .soft(box.y + box.height, 'Undo clears the next expression')
          .toBeLessThanOrEqual((await hero.boundingBox())!.y);
        expect.soft(box.x).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width).toBeLessThanOrEqual(320);
        expect.soft(await splitWords(page, '.toast')).toEqual([]);
        await undo.click();
        await expect(hero).toHaveText(before!);
      }
    }
  );
  test(
    'the full translation label stays in the reading column at triple text (R335)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await turnOnTranslationAssistance(page);
      await page.goto('/');
      await cardAtRest(page);
      await triple(page);
      await showMeaning(page);
      const action = page.locator('article.card button.translate');
      await action.tap();
      await settled(page);
      await expect(action).toHaveText('Hide translation');
      await action.scrollIntoViewIfNeeded();
      const extra = await action.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const col = el.closest('.reading')!.getBoundingClientRect();
        return Math.max(r.right - col.right, col.left - r.left, el.scrollWidth - el.clientWidth);
      });
      expect.soft(extra).toBeLessThanOrEqual(1);
      expect.soft(await splitWords(page, 'article.card button.translate')).toEqual([]);
      await action.tap();
      await expect(action).toHaveText('Translate');
    }
  );
  test(
    'the round total is readable while Undo is available (R445)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await planOnly(page, 'en-d11e4750b6ffe034');
      await page.goto('/');
      await cardAtRest(page);
      await page.keyboard.press('2');
      const total = page.locator('.state .completion');
      await expect(total).toHaveText('1 of 1 card');
      await settled(page);
      const undo = page.locator('.toast');
      await expect(undo.getByRole('button', { name: 'Undo' })).toBeVisible();
      const box = (await undo.boundingBox())!;
      expect((await total.boundingBox())!.y - box.y - box.height).toBeGreaterThanOrEqual(4);
    }
  );

  async function nextRoundOnScreen(page: Page, label: string) {
    await planOnly(page, 'en-d11e4750b6ffe034');
    await page.goto('/');
    await cardAtRest(page);
    await page.keyboard.press('2');
    const more = page.getByRole('button', { name: label });
    await expect(more).toBeVisible();
    await settled(page);
    const action = (await more.boundingBox())!;
    const area = (await page.locator('.state').boundingBox())!;
    expect(action.y + action.height, label).toBeLessThanOrEqual(area.y + area.height);
    return more;
  }

  test(
    'the first action at the end of a short round fits below the totals (R448)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      const more = await nextRoundOnScreen(page, 'Learn 10 more');
      await more.tap();
      await expect(page.locator('article.card .head')).toBeVisible();
    }
  );

  test(
    'the next round stays in view when the title and review date both wrap (R465)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      // Use the WCAG text spacing settings to exercise wider font metrics on every host.
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style');
          style.textContent = '.state-title, .state-body { letter-spacing: 0.12em; word-spacing: 0.16em; }';
          document.head.append(style);
        });
      });
      const more = await nextRoundOnScreen(page, 'Learn 10 more');
      await more.tap();
      await expect(page.locator('article.card .head')).toBeVisible();
    }
  );

  test(
    'two lines about the next review still leave room for the whole button (R449)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      for (const [language, code] of LANGUAGES) {
        if (code === 'en') continue;
        await useInterface(page, language, code);
        await nextRoundOnScreen(page, { 'pt-BR': pt, es, fr }[code].keepGoing!);
        await page.keyboard.press('z');
        await expect(page.locator('article.card .head')).toBeVisible();
      }
    }
  );

  test(
    'the end of the plan and the next ten cards fit the phone in French (R336)',
    { tag: '@regression' },
    async ({ learner: { page } }) => {
      await useInterface(page, 'Français', 'fr');
      await planOnly(page, 'en-311c5eb23803473d');
      await page.goto('/');
      await cardAtRest(page);
      await triple(page);
      await page.locator('article.card [aria-keyshortcuts="2"]').click();
      const end = page.locator('.state:has(.state-title)');
      const more = end.getByRole('button', { name: 'Apprendre 10 cartes de plus' });
      await expect(more).toBeVisible();
      await settled(page);
      expect.soft(await end.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect.soft(await splitWords(page, '.state:has(.state-title)')).toEqual([]);
      await more.click();
      await expect(page.locator('article.card .hero')).toBeVisible();
    }
  );
});

test(
  'every tab name stays inside the bar and can grow on a narrow phone (R356)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    for (const [language, code] of LANGUAGES) {
      if (code !== 'en') await useInterface(page, language, code);
      await page.goto('/settings');
      const labels = page.locator('.tabs .name');
      await expect(labels).toHaveCount(5);
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      for (const [width, scale] of [
        [390, 1],
        [320, 1],
        [440, 1],
        [440, 2],
        [390, 2],
        [320, 3]
      ] as const) {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
        await page.evaluate((n) => (document.documentElement.style.fontSize = n * 100 + '%'), scale);
        await settled(page);
        const result = await labels.evaluateAll((items) => {
          const bar = items[0]!.closest('nav')!.getBoundingClientRect();
          const names = items.map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect();
          });
          const cells = items.map((el) => el.closest('a')!.getBoundingClientRect());
          return {
            min: Math.min(...items.map((el) => parseFloat(getComputedStyle(el).fontSize))),
            sizes: new Set(items.map((el) => getComputedStyle(el).fontSize)).size,
            target: Math.min(...cells.flatMap((r) => [r.height, r.width])),
            gap: Math.min(...names.slice(1).map((n, i) => n.left - names[i]!.right)),
            bottom: bar.bottom - Math.max(...names.map((r) => r.bottom)),
            whole: names.every((r, i) => r.left >= cells[i]!.left - 1 && r.right <= cells[i]!.right + 1)
          };
        });
        const label = language + ' ' + width + ' at ' + scale + '×';
        expect.soft(result.target, label).toBeGreaterThanOrEqual(44);
        expect.soft(result.sizes, label).toBe(1);
        expect.soft(result.whole, label).toBe(true);
        expect.soft(result.gap, label).toBeGreaterThanOrEqual(4);
        expect.soft(result.bottom, label).toBeGreaterThanOrEqual(1);
        expect.soft(result.min, label).toBeGreaterThanOrEqual(11);
      }
    }
  }
);
