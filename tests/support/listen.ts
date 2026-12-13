/**
 * Helpers for Listen's browser tests and renders. The tests publish short test recordings for twelve catalog cards
 * (tools/audio/fixture-recordings.mjs); a learner's listening list is made by saving missed ratings for some of them
 * straight into the account database on the phone.
 */
import type { Page } from '@playwright/test';

/** Catalog cards that have test recordings, in catalog order */
export async function recordedCards(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(meta)).json();
    const catalog = await (await fetch(manifest.content.catalog)).json();
    const audio = await (await fetch(manifest.content.audioIndex)).json();
    return (catalog.cards as { i: string }[]).map((c) => c.i).filter((id) => audio.clips[id]);
  });
}

/**
 * Saves one missed rating ("Really hard", grade 1) for each card, `daysAgo` days back (one per card, oldest first
 * so the first card is the least recent miss). Reload the page afterwards.
 */
export async function saveMisses(page: Page, ids: readonly string[], daysAgo = 1): Promise<void> {
  await page.evaluate(
    async ({ ids, daysAgo }) => {
      const open = (name: string) =>
        new Promise<IDBDatabase>((resolve, reject) => {
          const r = indexedDB.open(name);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      const shell = await open('fluent-shell');
      const account = await new Promise<{ id: string }>((resolve) => {
        const r = shell.transaction('kv').objectStore('kv').get('account');
        r.onsuccess = () => resolve(r.result);
      });
      shell.close();
      const db = await open(`fluent-user-${account.id}`);
      const dayKey = (ms: number) => {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const base = Date.now() - daysAgo * 86_400_000;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('reviews', 'readwrite');
        ids.forEach((cardId, k) => {
          const at = base + k * 60_000;
          tx.objectStore('reviews').add({
            cardId,
            grade: 1,
            at,
            day: dayKey(at),
            before: null,
            early: false,
            durationMs: 4000
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { ids: [...ids], daysAgo }
  );
}

/** Opens Study › More actions and returns Listen's row */
export async function listenRow(page: Page) {
  await page.getByRole('button', { name: 'More actions' }).click();
  return page.getByRole('dialog').getByRole('button', { name: /^Listen/ });
}
