// @ts-nocheck  Browser-side seeding code passed to page.evaluate; the progress and layout tests exercise it.
/**
 * A month of realistic study history for the signed-in learner, written straight into the phone's
 * account database so screenshots show the app as a learner sees it after weeks of use, the way the
 * mockups do: 480 studied cards, today's plan 6 of 20 with "tried and true" (or the given star) up next, a week of reviews
 * with 90% scheduled recall, 12 new cards, a progress snapshot from 30 days ago and a backup yesterday.
 * For screenshots only; nothing here runs in the app.
 */

import type { Page } from '@playwright/test';
import { runFromAfternoon, settled } from './fluent.ts';

/**
 * Seeds the history; returns the IDs it used. Reload the page afterwards. The page's clock first moves to 15:00
 * local time today (runFromAfternoon), because "today's" reviews are spread over the hours before now: just after
 * midnight they would fall on the previous day and the week's numbers would change (R24).
 */
export async function seedDemoHistory(
  page: Page,
  { studied = 480, planTotal = 20, doneToday = 6, starTerm = 'tried and true' } = {}
): Promise<{ accountId: string; star: string; hidden: string }> {
  await runFromAfternoon(page);
  return page.evaluate(
    async ({
      studied,
      planTotal,
      doneToday,
      starTerm
    }: {
      studied: number;
      planTotal: number;
      doneToday: number;
      starTerm: string;
    }): Promise<any> => {
      const DAY = 86_400_000;
      const open = (name) =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open(name);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      const get = (db, store, key) =>
        new Promise((resolve) => {
          const r = db.transaction(store).objectStore(store).get(key);
          r.onsuccess = () => resolve(r.result);
        });
      const dayKey = (ms) => {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const startOfDay = (ms) => {
        const d = new Date(ms);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      };
      let seed = 7;
      const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

      const account = await get(await open('fluent-shell'), 'kv', 'account');
      const manifestUrl = document.querySelector('meta[name="fluent-release-manifest"]').content;
      const manifest = await (await fetch(manifestUrl)).json();
      const catalog = await (await fetch(manifest.content.catalog)).json();
      const cards = catalog.cards;
      const byTerm = (t) => cards.find((c) => c.t.toLowerCase() === t);
      const star = byTerm(starTerm) ?? cards[0];
      const hiddenCard = byTerm('take it with a grain of salt') ?? cards[cards.length - 1];
      const pool = [star, ...cards.filter((c) => c !== star && c !== hiddenCard)].slice(0, studied);

      const now = Date.now();
      const today = startOfDay(now);
      const memory = (id, lastReviewAt, stability, dueAt, state = 2) => ({
        stability,
        difficulty: 4 + rand() * 3,
        dueAt: new Date(dueAt),
        lastReviewAt: new Date(lastReviewAt),
        state,
        scheduleStatus: state === 2 ? 'review' : 'learning',
        cardId: id,
        reps: 3 + Math.floor(rand() * 6),
        lapses: rand() < 0.2 ? 1 : 0,
        scheduledDays: Math.round(stability),
        learningStep: 0
      });

      // Card states: 6 already done today, 14 due today (the star first), the rest scheduled ahead.
      const states = [];
      const plan = [];
      pool.forEach((c, i) => {
        const S = 2 + rand() * 60;
        if (i >= 1 && i <= doneToday) {
          const at = now - (doneToday + 1 - i) * 9 * 60_000;
          states.push({ id: c.i, memory: memory(c.i, at, S, at + S * DAY), hidden: false, updatedAt: at });
          plan.push(c.i);
        } else if (i === 0 || i <= planTotal - 1) {
          const last = now - S * DAY - (i === 0 ? 2 : 1) * DAY;
          states.push({
            id: c.i,
            memory: memory(c.i, last, S, today + (i === 0 ? 1 : 2 + i) * 60_000),
            hidden: false,
            updatedAt: last
          });
          plan.push(c.i);
        } else {
          const elapsed = S * (0.15 + rand() * 0.7);
          const last = now - elapsed * DAY;
          states.push({ id: c.i, memory: memory(c.i, last, S, last + S * DAY + DAY), hidden: false, updatedAt: last });
        }
      });
      states.push({ id: hiddenCard.i, memory: null, hidden: true, hiddenAt: now - 3 * DAY, updatedAt: now - 3 * DAY });
      // The star leads today's plan, then the six already done, then the rest.
      const order = [plan[0], ...plan.slice(1, doneToday + 1), ...plan.slice(doneToday + 1)];

      // Reviews: the last 7 days hold 72 (12 new cards, 50 scheduled recalls with 45 recalled, 10 learning steps).
      const perDay = [6, 10, 15, 10, 6, 11, 14];
      const reviews = [];
      let n = 0;
      // Today's six are scheduled recalls; the other 66 mix 12 new cards, 44 recalls and 10 learning steps.
      const shuffled = (list) =>
        list
          .map((v) => [rand(), v])
          .sort((a, b) => a[0] - b[0])
          .map(([, v]) => v);
      const kinds = [
        ...Array(doneToday).fill('recall'),
        ...shuffled([...Array(12).fill('new'), ...Array(50 - doneToday).fill('recall'), ...Array(10).fill('step')])
      ];
      const recallGrades = shuffled([...Array(45).fill(3), ...Array(5).fill(1)]);
      let recallIndex = 0;
      perDay
        .map((count, d) => ({ count, d }))
        .reverse()
        .forEach(({ count, d }) => {
          const dayStart = today - (6 - d) * DAY;
          const earlier = d === 6 ? Math.max(1, (now - today) / 3_600_000 - 1) : 12;
          for (let k = 0; k < count; k++) {
            const at =
              d === 6 && k < doneToday
                ? now - (doneToday - k) * 9 * 60_000
                : d === 6
                  ? today + rand() * earlier * 3_600_000
                  : dayStart + (9 + rand() * 12) * 3_600_000;
            const card = d === 6 && k < doneToday ? pool[k + 1] : pool[(n * 7 + 31) % pool.length];
            const kind = kinds[n];
            const before =
              kind === 'new'
                ? null
                : kind === 'step'
                  ? memory(card.i, at - 600_000, 0.1, at - 1_000, 1)
                  : memory(card.i, at - 9 * DAY, 9, at - 3_600_000);
            const grade = kind === 'recall' ? recallGrades[recallIndex++] : 3;
            reviews.push({
              cardId: card.i,
              grade,
              at,
              day: dayKey(at),
              before,
              early: false,
              durationMs: 2500 + Math.round(rand() * 6000)
            });
            n++;
          }
        });
      // Three earlier weeks of steady practice.
      for (let d = 7; d < 30; d++) {
        const dayStart = today - d * DAY;
        for (let k = 0; k < 6 + Math.floor(rand() * 8); k++) {
          const at = dayStart + (9 + rand() * 12) * 3_600_000;
          const card = pool[(n * 11 + 5) % pool.length];
          reviews.push({
            cardId: card.i,
            grade: rand() < 0.88 ? 3 : 1,
            at,
            day: dayKey(at),
            before: memory(card.i, at - 6 * DAY, 6, at - 3_600_000),
            early: false,
            durationMs: 3000
          });
          n++;
        }
      }

      const db = await open(`fluent-user-${account.id}`);
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['cards', 'reviews', 'snapshots', 'meta'], 'readwrite');
        tx.objectStore('cards').clear();
        tx.objectStore('reviews').clear();
        for (const s of states) tx.objectStore('cards').put(s);
        for (const r of reviews) tx.objectStore('reviews').add(r);
        tx.objectStore('snapshots').put({ day: dayKey(today - 30 * DAY), estimate: 400, studied: studied - 40 });
        tx.objectStore('meta').put({ day: dayKey(now), ids: order }, 'plan');
        tx.objectStore('meta').put(now - DAY, 'lastBackupAt');
        // The level saved at sign-in knew none of this history; without it the app works it out from the ratings
        tx.objectStore('meta').delete('level');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return { accountId: account.id, star: star.i, hidden: hiddenCard.i };
    },
    { studied, planTotal, doneToday, starTerm }
  );
}

/** Save one estimate for a chosen local day so Progress can show its change. */
export async function setEstimateGain(
  page: Page,
  accountId: string,
  current: number,
  gain = 18,
  days = 30
): Promise<void> {
  await page.evaluate(
    async ({ accountId, estimate, days }: { accountId: string; estimate: number; days: number }) => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open(`fluent-user-${accountId}`);
        r.onsuccess = () => resolve(r.result);
      });
      const d = new Date();
      d.setDate(d.getDate() - days);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      await new Promise((resolve) => {
        const tx = db.transaction('snapshots', 'readwrite');
        const store = tx.objectStore('snapshots');
        store.clear();
        store.put({ day, estimate, studied: 440 });
        tx.oncomplete = resolve;
      });
      db.close();
    },
    { accountId, estimate: current - gain, days }
  );
}

/**
 * Days of usage statistics on the phone for the last `used` days, the plan finished on `finished` of them, so the
 * learner profile (apps/learner/src/lib/progress/profile.ts) can suggest a number of new cards. Reload afterwards: the
 * profile is built once per launch.
 */
export async function seedUsageDays(
  page: Page,
  accountId: string,
  { used, finished }: { used: number; finished: number }
): Promise<void> {
  await page.evaluate(
    async ({ accountId, used, finished }: { accountId: string; used: number; finished: number }) => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('fluent-usage');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('days', 'readwrite');
        // The learner signed in on the real clock, before the page's clock went back to this afternoon. From 21:00
        // to midnight in São Paulo the real UTC day is already tomorrow's, so that day is dropped: only the page's
        // own days count.
        const today = new Date().toISOString().slice(0, 10);
        tx.objectStore('days').delete(IDBKeyRange.bound(`${accountId}|${today}`, `${accountId}|\uffff`, true));
        for (let i = 1; i <= used; i++) {
          const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
          const counters = { 'session.count': 1, ...(i <= finished ? { 'study.done': 1 } : {}) };
          tx.objectStore('days').put({
            key: `${accountId}|${day}`,
            accountId,
            day,
            revision: 1,
            sentRevision: 1,
            data: { schema: 1, day, counters, timings: {}, context: {}, errors: [] }
          });
        }
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { accountId, used, finished }
  );
}

/** Expose the entire report for the Day and Night comparison, at the original phone width. */
export async function expandProgress(page: Page): Promise<void> {
  // The profile can appear after the history. It adds a full section to the seeded report.
  await page.locator('.suggestion').waitFor();
  const scroll = page.locator('.screen .scroll');
  await page.evaluate(() => document.fonts.ready);
  // The tab bar rises a little more on a taller screen (`--tabbar-lift`, up to 8 px, decision 0544), so one step can leave
  // the list a few pixels short on Safari's shorter phone: grow again by what is still hidden, until nothing is
  for (let step = 0; step < 4; step++) {
    const more = await scroll.evaluate((el) => el.scrollHeight - el.clientHeight);
    if (more <= 1) break;
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.width, height: size.height + more });
    await settled(page);
  }
  // The extra height can put this picture outside phone proportions (0164).
  const notice = page.locator('.desktop-note');
  if (await notice.isVisible()) await notice.getByRole('button').click();
  await notice.waitFor({ state: 'detached' });
  await page.waitForFunction(() => {
    const list = document.querySelector('.screen .scroll');
    return list && list.scrollHeight <= list.clientHeight + 1;
  });
}
