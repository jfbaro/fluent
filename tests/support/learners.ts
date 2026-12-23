/**
 * Learners at each point of their life with Fluent, for journeys that must hold for all of them: from someone who has
 * just signed in to someone with a month of history, back after a month away or with answers still to be saved. Each
 * one starts from the signed-in phone of the `learner` fixture and is left in that state, open on Study.
 */
import { expect, type Page } from '@playwright/test';
import {
  accountRecords,
  addExpression,
  coverCatalog,
  finishSession,
  heroText,
  offlineReady,
  showMeaning
} from './fluent.ts';
import { seedDemoHistory } from './demo-history.ts';

export interface LearnerState {
  /** Who this is, to complete "for …" in a test's name */
  who: string;
  /** What Study shows on opening: a card, or the end of the day's plan */
  study: 'card' | 'done';
  prepare(page: Page): Promise<void>;
}

/** Everything the learner did that must never be lost, as the phone has it on disk, in a form a test can compare */
export async function savedStudy(page: Page) {
  const [reviews, cards, own] = await Promise.all([
    accountRecords<{ cardId: string; at: number; grade: number }>(page, 'reviews'),
    accountRecords<{ id: string; hidden?: boolean; memory: { dueAt: Date } | null }>(page, 'cards'),
    accountRecords<{ id: string; term: string; meaning: string; note?: string }>(page, 'personal')
  ]);
  return {
    answers: reviews.map((r) => `${r.cardId} ${r.at} ${r.grade}`).sort(),
    hidden: cards
      .filter((c) => c.hidden)
      .map((c) => c.id)
      .sort(),
    due: cards
      .filter((c) => c.memory)
      .map((c) => `${c.id} ${new Date(c.memory!.dueAt).getTime()}`)
      .sort(),
    own: own.map((o) => [o.id, o.term, o.meaning, o.note ?? ''].join(' | ')).sort()
  };
}

/** Rates the card on screen with a key and waits for the next card or the end of the round */
export async function answer(page: Page, key: '1' | '2' | '3'): Promise<void> {
  const term = await heroText(page);
  await showMeaning(page);
  await page.keyboard.press(key);
  // Nothing is on the card's place once the round has ended: read it without waiting for a card
  await expect.poll(() => heroNow(page)).not.toBe(term);
}

/**
 * What the card on screen names right now, or '' where there is none, as at the end of a round. One read in the page,
 * which never waits: `heroText` waits for a card, so a poll that first counted the cards and then read one could start
 * waiting for a card that had just gone (the summary replaced it) and end only when the test did. In Safari a first
 * round failed that way, and the poll then reported the last card it had seen.
 */
export const heroNow = (page: Page) =>
  page.evaluate(() => document.querySelector('article.card .hero')?.textContent?.trim() ?? '');

/** Hides the card on screen, agreeing when Fluent asks */
export async function hideCard(page: Page): Promise<void> {
  const before = (await savedStudy(page)).hidden.length;
  await page.keyboard.press('h');
  const sheet = page.locator('dialog[open]');
  await sheet.getByRole('button', { name: 'Hide card', exact: true }).click();
  await expect.poll(async () => (await savedStudy(page)).hidden.length).toBe(before + 1);
  await sheet.waitFor({ state: 'detached' });
}

/**
 * The month of history the screenshots use, with the rating behind every schedule. On a real phone a card is scheduled
 * by its latest rating and by nothing else (decision 0115), and the screenshots' history leaves out the older ones.
 */
async function monthOfHistory(page: Page): Promise<void> {
  await seedDemoHistory(page);
  await page.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('fluent-user-'))!.name!;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(['cards', 'reviews'], 'readwrite');
    const reviews = tx.objectStore('reviews');
    const cards = tx.objectStore('cards').getAll();
    const rated = reviews.getAll();
    rated.onsuccess = () => {
      const known = new Set((rated.result as { cardId: string }[]).map((r) => r.cardId));
      for (const { id, memory } of cards.result as { id: string; memory: { lastReviewAt: Date } | null }[]) {
        if (!memory || known.has(id)) continue;
        const at = memory.lastReviewAt.getTime();
        const day = new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
        reviews.add({ cardId: id, grade: 3, at, day, before: null, early: false, durationMs: 3000, after: memory });
      }
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  });
}

async function openStudy(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForSelector('article.card');
}

export const LEARNERS: readonly LearnerState[] = [
  { who: 'someone who has just signed in', study: 'card', prepare: async () => undefined },
  {
    who: 'someone in the middle of a round',
    study: 'card',
    prepare: async (page) => {
      for (const key of ['1', '2', '3'] as const) await answer(page, key);
      await hideCard(page);
      await openStudy(page);
    }
  },
  { who: 'someone who has finished today', study: 'done', prepare: (page) => finishSession(page, 5) },
  {
    who: 'someone with their own expressions and private notes',
    study: 'card',
    prepare: async (page) => {
      await addExpression(page, 'move the needle', 'to make a real difference', { note: 'Ana said it on the call' });
      await addExpression(page, 'boil the ocean');
      await openStudy(page);
    }
  },
  {
    who: 'someone with a month of history',
    study: 'card',
    prepare: async (page) => {
      await monthOfHistory(page);
      await openStudy(page);
    }
  },
  {
    who: 'someone back after a month away',
    study: 'card',
    prepare: async (page) => {
      await monthOfHistory(page);
      await page.clock.setSystemTime(await page.evaluate(() => new Date().setDate(new Date().getDate() + 31)));
      await openStudy(page);
    }
  },
  {
    who: 'someone who has met every card, with none due until tomorrow',
    study: 'done',
    prepare: async (page) => {
      await coverCatalog(page, 'due tomorrow');
      await openStudy(page);
    }
  },
  {
    who: 'someone who has hidden every card',
    study: 'done',
    prepare: async (page) => {
      await coverCatalog(page, 'hidden');
      await openStudy(page);
    }
  },
  {
    who: 'someone with answers given offline and not saved yet',
    study: 'card',
    prepare: async (page) => {
      await offlineReady(page);
      await page.context().setOffline(true);
      await answer(page, '2');
      await answer(page, '1');
      await openStudy(page);
    }
  }
];
