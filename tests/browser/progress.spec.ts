/** Progress, computed on the phone from local history (requirements: Progress). */
import type { Page } from '@playwright/test';
import { expandProgress, seedDemoHistory, seedUsageDays, setEstimateGain } from '../support/demo-history.ts';
import {
  LANGUAGES,
  comeBackAfter,
  fadesAtEnd,
  localCount,
  offlineReady,
  settingsSaved,
  settled,
  showMeaning,
  useInterface
} from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

/** The row of Progress with this title: "New card difficulty" also says "new cards", so a row is found by its title alone */
const metric = (page: Page, title: string) => page.locator('.metric', { has: page.getByText(title, { exact: true }) });

test('a new learner sees one sentence about what will appear, not empty charts, and goes to Study from it (decision 0090)', async ({
  learner: { page }
}) => {
  await page.goto('/progress');
  await expect(page.getByRole('heading', { name: 'Your progress starts here' })).toBeVisible();
  await expect(
    page.getByText('After your first card, see how much you’re likely to remember and when to review.')
  ).toBeVisible();
  await expect(page.locator('.chart')).toHaveCount(0);
  await expect(page.locator('.metric')).toHaveCount(0);
  await page.getByRole('button', { name: 'Go to Study' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test(
  'a month of history: estimate, its change, recall, reviews and new cards per period, at any time of day (R24)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const seeded = await seedDemoHistory(page);
    await page.goto('/progress');
    const num = page.locator('.num').first();
    await expect(num).toHaveText(/^\d+$/);
    const estimate = Number(await num.textContent());
    expect(estimate).toBeGreaterThan(300);
    expect(estimate).toBeLessThanOrEqual(480);
    await expect(page.getByText('of 480 cards')).toBeVisible();
    // An estimate for today, said to be one, apart from the period's activity below (decision 0189)
    await expect(page.locator('.kicker')).toHaveText('Estimated recall today');
    await expect(page.getByText('How many studied cards you’d likely remember, excluding hidden cards.')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Activity' })).toBeVisible();
    await setEstimateGain(page, seeded.accountId, estimate, 18);
    await page.reload();
    await expect(page.getByText('Up 18 cards in 30 days')).toBeVisible();

    // 7 days (the default period)
    await expect(page.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
    const detail = page.locator('.metric.level .m-sub');
    await expect(detail).toBeVisible();
    const remaining = await detail.evaluate((el) => el.parentElement!.clientWidth - el.getBoundingClientRect().width);
    expect(Math.abs(remaining)).toBeLessThan(1);
    await expect(page.locator('.range')).toHaveCSS(
      'font-size',
      await detail.evaluate((el) => getComputedStyle(el).fontSize)
    );
    const reviewsChart = page.locator('.chart').first();
    await expect(reviewsChart.locator('.axis-tick')).toHaveCount(7);
    await expect(metric(page, 'Recall retention')).toContainText('90%');
    await expect(metric(page, 'Recall retention')).toContainText('45 of 50 scheduled recalls');
    await expect(metric(page, 'Reviews')).toContainText('72');
    await expect(metric(page, 'New cards')).toContainText('12');
    // Every bar is drawn in proportion to the busiest day, and the table holds the same numbers
    const values = (await page.locator('table.visually-hidden').first().locator('td').allTextContents()).map(Number);
    expect(values).toEqual([6, 10, 15, 10, 6, 11, 14]);

    await page.getByRole('radio', { name: 'Today' }).click();
    await expect(page.locator('h3.group')).toHaveText('Reviews by hour');
    await expect(metric(page, 'Reviews')).toContainText('14');

    await page.getByRole('radio', { name: '30 days' }).click();
    await expect(reviewsChart.locator('.col')).toHaveCount(30);
    const month = Number((await metric(page, 'Reviews').locator('.m-value').textContent())?.replace(/\D/g, ''));
    expect(month).toBeGreaterThan(72);
    // The period changes the activity, never today's estimate
    await expect(num).toHaveText(String(estimate));
  }
);

/** Make a real rating offline and keep its time independent of the test runner's clock. */
async function rateAt(page: Page, at: string) {
  await offlineReady(page);
  await page.context().setOffline(true);
  await page.clock.setSystemTime(new Date(at));
  await page.goto('/');
  await showMeaning(page);
  await page.keyboard.press('2');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await page.goto('/progress');
  await page.getByRole('radio', { name: 'Today' }).click();
  await expect(metric(page, 'Reviews').locator('.m-value')).toHaveText('1');
}

test.describe('Today when the clocks change', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  for (const [at, hour] of [
    ['2026-03-08T03:24:00-07:00', 3],
    ['2026-11-01T02:36:00-08:00', 2]
  ] as const) {
    test(
      `the table and chart both show the rating at ${hour} AM local time (R452)`,
      { tag: '@regression' },
      async ({ learner: { page } }) => {
        await rateAt(page, at);
        const table = page.locator('table.visually-hidden').first();
        await expect(table.locator('td').nth(hour)).toHaveText('1');
        // A day with 24 ordinary hours supplies each label once, in clock order.
        const names = await page.evaluate(() => {
          const clock = new Intl.DateTimeFormat('en', { hour: 'numeric' });
          return Array.from({ length: 24 }, (_, h) => clock.format(new Date(2026, 0, 1, h)));
        });
        await expect(table.locator('th')).toHaveText(names);
      }
    );
  }
});

test(
  'coming back offline after midnight moves yesterday’s rating out of Today (R453)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await rateAt(page, '2026-12-19T23:57:00-03:00');
    await comeBackAfter(page, 10 * 60_000);
    await expect(metric(page, 'Reviews').locator('.m-value')).toHaveText('0');
    await expect(page.getByRole('radio', { name: 'Today' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: '7 days' }).click();
    const days = page.locator('table.visually-hidden').first().locator('td');
    await expect(days).toHaveText(['0', '0', '0', '0', '0', '1', '0']);
  }
);

test.describe('a flight with Progress open', () => {
  // Let the same DevTools session set both zones.
  test.use({ timezoneId: '' });
  test.beforeEach(({ browserName }) =>
    test.skip(browserName !== 'chromium', 'only Chrome can switch zones mid-page (checked 2026-12-22)')
  );

  test(
    'the last date in the table follows the phone to a new time zone (R455)',
    { tag: '@regression' },
    async ({ learner: { page }, context }) => {
      const flight = await context.newCDPSession(page);
      await flight.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Sao_Paulo' });
      await rateAt(page, '2026-12-20T20:45:00-03:00');
      await page.getByRole('radio', { name: '7 days' }).click();
      const last = page.locator('table.visually-hidden').first().locator('th').last();
      await expect(last).toHaveText('Dec 20, 2026');
      await flight.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
      await comeBackAfter(page, 10 * 60_000);
      await expect(page.locator('.range')).toContainText('21');
      await expect(last).toHaveText('Dec 21, 2026');
    }
  );
});

test('after a month away, the estimate and hardest expressions remain even with no recent ratings', async ({
  learner: { page }
}) => {
  await seedDemoHistory(page);
  await offlineReady(page);
  await page.context().setOffline(true);
  await page.clock.setSystemTime(await page.evaluate(() => new Date().setDate(new Date().getDate() + 31)));
  await page.goto('/progress');
  await page.getByRole('radio', { name: '30 days' }).click();
  await expect(metric(page, 'Reviews').locator('.m-value')).toHaveText('0');
  await expect(metric(page, 'Days studied').locator('.m-value')).toHaveText('0 of 30');
  await expect(page.locator('.big .of')).toHaveText('of 480 cards');
  await expect(page.locator('ul.hardest li')).toHaveCount(5);
});

test('rating a card updates Progress straight away @smoke', async ({ learner: { page } }) => {
  await showMeaning(page);
  await page.keyboard.press('2');
  await page.waitForTimeout(800);
  await page.goto('/progress');
  await page.getByRole('radio', { name: 'Today' }).click();
  await expect(metric(page, 'Reviews')).toContainText('1');
  await expect(metric(page, 'New cards')).toContainText('1');
});

test('Progress shows the target, time and days studied, what comes up and the hardest expressions (decision 0065)', async ({
  learner: { page }
}) => {
  await seedDemoHistory(page);
  await page.goto('/progress');
  await expect(metric(page, 'Recall retention')).toContainText('Your target: 90%');
  await expect(metric(page, 'Days studied')).toContainText('7 of 7');
  await expect(metric(page, 'Time studied').locator('.m-value')).toHaveText(/^\d+\smin$/);
  await page.getByRole('radio', { name: 'Today' }).click();
  await expect(metric(page, 'Days studied')).toHaveCount(0);
  await expect(metric(page, 'Time studied')).toBeVisible();

  // Coming up: the seven days after today (decision 0104); what is due today is Study's.
  const coming = page.locator('.chart').nth(1);
  await expect(coming.locator('.col')).toHaveCount(7);
  const due = (await page.locator('table.visually-hidden').nth(1).locator('td').allTextContents()).map(Number);
  const total = due.reduce((a, b) => a + b, 0);
  expect(total).toBeGreaterThan(0);
  await expect(page.getByText(`${total} reviews due in the next 7 days`)).toBeVisible();

  // The expressions missed most lately, hardest first, each with its meaning (decision 0104); one opens its page.
  await expect(page.getByText('The ones you missed most lately, hardest first.')).toBeVisible();
  const hardest = page.locator('ul.hardest li');
  await expect(hardest).toHaveCount(5);
  const meanings = (await hardest.locator('.meaning').allTextContents()).map((m) => m.trim());
  expect(meanings).toHaveLength(5);
  expect(new Set(meanings).size, 'each row says something of its own').toBe(5);
  const term = (await hardest.first().locator('.term').textContent())?.trim() ?? '';
  await hardest.first().getByRole('button').click();
  await expect(page).toHaveURL(/\/library\/[^/]+$/);
  await expect(page.getByText(term, { exact: true }).first()).toBeVisible();
});

test(
  'the reviews done and the reviews coming up show the same days in the same order, each bar with its number (R107)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await seedDemoHistory(page);
    await page.goto('/progress');
    const charts = page.locator('.chart');
    await expect(charts).toHaveCount(2);
    // The page runs on under the bottom of the card: its last line in view fades out instead of being cut through.
    await expect.poll(() => fadesAtEnd(page)).toBe(true);
    const days = (chart: number) => charts.nth(chart).locator('.axis-tick').allTextContents();
    expect(await days(1)).toEqual(await days(0));
    // Today closes the reviews done, and stands out; Coming up starts the day after.
    await expect(charts.first().locator('.axis-tick').last()).toHaveClass(/\bnow\b/);
    await expect(charts.nth(1).locator('.axis-tick.now')).toHaveCount(0);

    for (const chart of [0, 1]) {
      // Each bar shows the number the table for screen readers holds; a day with none shows no number.
      const shown = await charts
        .nth(chart)
        .locator('.col')
        .evaluateAll((cols) => cols.map((col) => col.querySelector('.value')?.textContent?.trim() ?? '0'));
      const table = await page.locator('table.visually-hidden').nth(chart).locator('td').allTextContents();
      expect(shown).toEqual(table);
      // The tallest bar leaves room for its number: nothing reaches the top of its chart.
      const room = await charts.nth(chart).evaluate((el) => {
        const top = el.getBoundingClientRect().top;
        const value = Math.min(...[...el.querySelectorAll('.value')].map((v) => v.getBoundingClientRect().top - top));
        const fill = Math.min(...[...el.querySelectorAll('.fill')].map((f) => f.getBoundingClientRect().top - top));
        return { value, fill };
      });
      expect(room.value).toBeGreaterThanOrEqual(0);
      expect(room.fill).toBeGreaterThan(room.value);
    }
  }
);

test(
  'each activity chart says which days it covers, and its table names days or hours in the interface language (R167)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await seedDemoHistory(page);
    // The browser speaks English; Fluent is set to Portuguese, so every date follows Fluent
    await useInterface(page, 'Português', 'pt-BR');
    await page.goto('/progress');
    const expected = (days: number) =>
      page.evaluate((days) => {
        const to = new Date();
        to.setHours(0, 0, 0, 0);
        const from = new Date(to);
        from.setDate(from.getDate() - days + 1);
        const short: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
        return {
          range: new Intl.DateTimeFormat('pt-BR', short).formatRange(from, to),
          first: new Intl.DateTimeFormat('pt-BR', { ...short, year: 'numeric' }).format(from),
          midnight: new Intl.DateTimeFormat('pt-BR', { hour: 'numeric' }).format(to)
        };
      }, days);
    const range = page.locator('p.range');
    const firstRow = page.locator('table.visually-hidden').first().locator('th').first();

    const week = await expected(7);
    await expect(range).toHaveText(week.range);
    await expect(firstRow).toHaveText(week.first);
    await page.getByRole('radio', { name: '30 dias' }).click();
    const month = await expected(30);
    await expect(range).toHaveText(month.range);
    await expect(firstRow).toHaveText(month.first);
    await expect(page.locator('table.visually-hidden caption').first()).toContainText(month.range);
    // Today's chart is by hour: no range of days, and its table names hours
    await page.getByRole('radio', { name: 'Hoje' }).click();
    await expect(range).toHaveCount(0);
    await expect(firstRow).toHaveText(month.midnight);
  }
);

test(
  'the bars of the days to come stand out from the card at 3:1 or more, in Day and in Night (R164)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await seedDemoHistory(page);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/progress');
      const ratio = await page
        .locator('.chart.ahead .fill:not(.zero)')
        .first()
        .evaluate((fill) => {
          const rgb = (el: Element) =>
            getComputedStyle(el)
              .backgroundColor.match(/[\d.]+/g)!
              .slice(0, 3)
              .map(Number);
          const luminance = (c: number[]) =>
            c
              .map((v) => v / 255)
              .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
              .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
          // The bar as drawn: its colour at its opacity over the card
          const card = rgb(fill.closest('.surface')!);
          const alpha = Number(getComputedStyle(fill).opacity);
          const a = luminance(rgb(fill).map((v, i) => alpha * v + (1 - alpha) * card[i]!));
          const b = luminance(card);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        });
      expect(ratio, colorScheme).toBeGreaterThanOrEqual(3);
    }
  }
);

test(
  'a learner who rarely finishes the plan is offered fewer new cards, and Not now keeps it away, at any time of day (R82)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const { accountId } = await seedDemoHistory(page);
    await seedUsageDays(page, accountId, { used: 10, finished: 2 });
    await page.reload();
    await page.waitForSelector('article.card');
    await page.goto('/progress');
    await expect(page.getByText('Make your plan lighter?')).toBeVisible();
    // The ten seeded days, and today's, on which the plan is not finished yet.
    await expect(
      page.getByText(/^You finished your plan on 2 of the last 11\u00a0days you opened Fluent\./)
    ).toBeVisible();
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByText('Make your plan lighter?')).toHaveCount(0);
    await expect.poll(() => localCount(page, 'suggestion.dismissed')).toBe(1);
    await page.reload();
    await expect(metric(page, 'Recall retention')).toBeVisible();
    await expect(page.getByText('Make your plan lighter?')).toHaveCount(0);
  }
);

test('taking the suggestion changes new cards per day at once', async ({ learner: { page } }) => {
  const { accountId } = await seedDemoHistory(page);
  await seedUsageDays(page, accountId, { used: 10, finished: 2 });
  await page.reload();
  await page.waitForSelector('article.card');
  await page.goto('/progress');
  await page.getByRole('button', { name: 'Try 5 a day' }).click();
  await expect(page.getByText('Make your plan lighter?')).toHaveCount(0);
  await settingsSaved(page, { newPerDay: 5 });
  await page.goto('/settings');
  await expect(page.locator('button.row', { hasText: 'Study' })).toContainText('5 new a day');
  await expect.poll(() => localCount(page, 'suggestion.accepted')).toBe(1);
});

test(
  'a difficult card returns to its row and period in Progress (R211)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await seedDemoHistory(page);
    await page.goto('/progress');
    await page.getByRole('radio', { name: '30 days' }).click();
    const entry = page.locator('.hardest button').first();
    await entry.scrollIntoViewIfNeeded();
    await entry.click();
    await expect(page.locator('button.back')).toHaveText('Progress');
    await expect(page.locator('.tab.on')).toHaveText('Progress');
    await page.locator('button.back').click();
    await expect(page.getByRole('radio', { name: '30 days' })).toBeChecked();
    await expect(entry).toBeFocused();
    await expect(entry).toBeInViewport();
  }
);

test(
  'the first review shows a singular total and a peak of one (R212)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await showMeaning(page);
    await page.locator('button.rating-right').click();
    await expect(page.locator('button.count')).toHaveAttribute('aria-label', /^Today’s plan: 1 of/);
    await page.goto('/progress');
    await expect.soft(page.locator('.big .of')).toHaveText('of 1 card');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await expect(page.locator('.metric.level')).toHaveCSS('flex-direction', 'column');
    expect(await page.locator('.metric.level .m-value').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
      true
    );
    for (const name of ['Today', '30 days']) {
      await page.getByRole('radio', { name }).click();
      await expect.soft(page.locator('.chart').first().locator('.value')).toHaveText('1');
    }
  }
);

test(
  'the estimate, total and chart labels stay whole and apart at large text sizes (R317)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await seedDemoHistory(page);
    await page.setViewportSize({ width: 320, height: 568 });
    for (const [name, language] of LANGUAGES) {
      if (language !== 'en') await useInterface(page, name, language);
      await page.goto('/progress');
      await expect(page.locator('.big .num')).toHaveText(/^\d{3}$/);
      for (const scale of [3, 2, 1.3, 1]) {
        await page.evaluate((factor) => (document.documentElement.style.fontSize = factor * 100 + '%'), scale);
        for (const period of [1, 0, 2]) {
          await page.getByRole('radio').nth(period).click();
          await page.evaluate(() => document.fonts.ready);
          await settled(page);
          // Check the text ink. A grid cell can be inside the page even when its digits are clipped.
          const problems = await page.evaluate((large) => {
            const errors: string[] = [];
            const report = document.querySelector('.screen .scroll')!;
            const bounds = report.getBoundingClientRect();
            if (large) {
              for (const chart of report.querySelectorAll('.chart')) {
                const values = [...chart.querySelectorAll('.amount')].filter(
                  (el) => getComputedStyle(el).visibility === 'visible'
                );
                const counts = [...chart.nextElementSibling!.querySelectorAll('td')];
                if (
                  values.length !== counts.length ||
                  values.some((el, i) => el.textContent !== counts[i]!.textContent)
                )
                  errors.push('counts differ from the table');
              }
            }
            const labels: DOMRect[] = [];
            for (const el of report.querySelectorAll('.big span, .chart .axis-tick, .chart .value, .chart .amount')) {
              if (!el.textContent?.trim() || getComputedStyle(el).visibility === 'hidden') continue;
              const range = document.createRange();
              range.selectNodeContents(el);
              const lines = [...range.getClientRects()].filter((r) => r.width);
              if (lines.length !== 1) errors.push('split ' + el.textContent);
              for (const r of lines) {
                if (r.left < bounds.left || r.right > bounds.right) errors.push('cut ' + el.textContent);
                if (
                  labels.some(
                    (b) => r.left < b.right && r.right > b.left && r.top < b.bottom - 1 && r.bottom > b.top + 1
                  )
                )
                  errors.push('overlap ' + el.textContent);
                labels.push(r);
              }
            }
            return errors;
          }, scale >= 2);
          expect(problems, language + ' at ' + scale + 'x, period ' + period).toEqual([]);
        }
      }
    }
  }
);

test(
  'the whole Progress comparison shows the first and last rows without the desktop notice (R318)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const { accountId } = await seedDemoHistory(page);
    await seedUsageDays(page, accountId, { used: 10, finished: 9 });
    await page.reload();
    await page.waitForSelector('article.card');
    await page.goto('/progress');
    const phone = page.viewportSize()!;
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('.hardest .row').last()).toBeVisible();
      await expandProgress(page);
      await expect(page.locator('.desktop-note')).toBeHidden();
      await expect(page.locator('.big')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.hardest .row').last()).toBeInViewport({ ratio: 1 });
      await page.setViewportSize(phone);
    }
  }
);

test(
  'the change from yesterday names one card in either direction in all four languages (R348)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    const { accountId } = await seedDemoHistory(page);
    const changes = {
      en: ['Up 1 card since yesterday', 'Down 1 card since yesterday', 'No change since yesterday'],
      'pt-BR': ['1 cartão a mais desde ontem', '1 cartão a menos desde ontem', 'Sem mudança desde ontem'],
      es: ['1 tarjeta más desde ayer', '1 tarjeta menos desde ayer', 'Sin cambios desde ayer'],
      fr: ['1 carte de plus depuis hier', '1 carte de moins depuis hier', 'Aucun changement depuis hier']
    };
    for (const [name, language] of LANGUAGES) {
      if (language !== 'en') await useInterface(page, name, language);
      await page.goto('/progress');
      await expect(page.locator('.num')).toHaveText(/^\d+$/);
      const estimate = Number(await page.locator('.num').textContent());
      for (const [index, delta] of [1, -1, 0].entries()) {
        await setEstimateGain(page, accountId, estimate, delta, 1);
        await page.reload();
        await expect(page.locator('.change')).toHaveText(changes[language][index]!);
      }
    }
  }
);

test(
  'the first view shows all seven days above the bottom fade on a 390 point phone (R349)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    // Leave 93 points for the status bar and home indicator and use the longer date range across New Year.
    await page.setViewportSize({ width: 390, height: 751 });
    const { accountId } = await seedDemoHistory(page);
    await page.clock.setSystemTime(new Date('2027-01-04T15:00:00-03:00'));
    await setEstimateGain(page, accountId, 451, 18);
    for (const [name, language] of LANGUAGES) {
      if (language !== 'en') await useInterface(page, name, language);
      await page.goto('/progress');
      const chart = page.locator('.chart').first();
      await expect(chart.locator('.axis-tick')).toHaveCount(7);
      await expect(page.locator('.change')).toBeInViewport({ ratio: 1 });
      await settled(page);
      const room = await chart.evaluate((el) => {
        const report = el.closest('.scroll')!;
        if (report.scrollTop) throw Error('The report should open at the top');
        return report.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
      });
      expect(room, language).toBeGreaterThanOrEqual(22);
    }
  }
);

test(
  'a single scheduled review reads in the singular in every language (R350)',
  { tag: '@regression' },
  async ({ learner: { page } }) => {
    await seedDemoHistory(page);
    await page.clock.setSystemTime(await page.evaluate(() => Date.now() + 24 * 60 * 60 * 1000));
    await page.goto('/');
    await showMeaning(page);
    await page.keyboard.press('2');
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
    const one = {
      en: '1 of 1 scheduled recall',
      'pt-BR': '1 de 1 revisão agendada',
      es: '1 de 1 repaso programado',
      fr: '1 sur 1 rappel prévu'
    };
    for (const [name, lang] of LANGUAGES) {
      if (lang !== 'en') await useInterface(page, name, lang);
      await page.goto('/progress');
      await page.getByRole('radio').first().click();
      await expect(page.locator('.metric:not(.level)').first().locator('.m-sub').first()).toHaveText(
        new RegExp('^' + one[lang] + '(\\s|$)')
      );
    }
  }
);
