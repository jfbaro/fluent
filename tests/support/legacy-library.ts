import type { PersonalExpression, ReviewRecord } from '../../apps/learner/src/lib/storage/db.ts';

/** The version 1 stores from 32be6d3. Runs in IndexedDB in both the browser and the unit tests. */
export async function legacyLibrary(accountId: string) {
  const name = `fluent-user-${accountId}`;
  const at = Date.parse('2026-12-12T14:00:00Z');
  const expression: PersonalExpression = {
    id: 'u-legacy',
    term: 'read the room',
    meaning: 'Notice how the group feels',
    note: 'From the team meeting',
    private: true,
    status: 'private',
    createdAt: at,
    updatedAt: at
  };
  const rating = {
    id: 7,
    cardId: expression.id,
    grade: 3,
    at: at + 5000,
    day: '2026-12-12',
    before: null,
    early: false,
    durationMs: 3000
  } satisfies ReviewRecord;
  await new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore('cards', { keyPath: 'id' });
      const reviews = db.createObjectStore('reviews', { keyPath: 'id', autoIncrement: true });
      reviews.createIndex('day', 'day');
      reviews.createIndex('cardId', 'cardId');
      reviews.add(rating);
      db.createObjectStore('mine', { keyPath: 'id' }).add(expression);
      db.createObjectStore('outbox', { keyPath: 'id' });
      db.createObjectStore('snapshots', { keyPath: 'day' });
      db.createObjectStore('meta').put({ autoSync: false }, 'settings');
    };
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
    open.onerror = () => reject(open.error);
  });
  return { name, expression, rating };
}
