/**
 * Account-scoped IndexedDB. Learning history lives here and nowhere else (docs/decisions/0002).
 * One database per account: fluent-user-<accountId>. A small shell database remembers the last account.
 */

export interface MemoryState {
  stability: number;
  difficulty: number;
  dueAt: Date;
  lastReviewAt: Date | null;
  state: 0 | 1 | 2 | 3;
  scheduleStatus: string;
  cardId: string;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
}

export interface CardState {
  id: string;
  memory: MemoryState | null;
  hidden: boolean;
  hiddenAt?: number;
  updatedAt: number;
}

export interface ReviewRecord {
  id?: number;
  cardId: string;
  grade: 1 | 3 | 4;
  at: number;
  day: string;
  /** Memory state before this review: used for Undo, progress and backups */
  before: MemoryState | null;
  early: boolean;
  durationMs: number;
}

export type PersonalStatus = 'private' | 'queued' | 'with_editor' | 'accepted' | 'rejected' | 'withdrawn';

export interface PersonalExpression {
  id: string;
  term: string;
  meaning: string;
  note: string;
  private: boolean;
  status: PersonalStatus;
  createdAt: number;
  updatedAt: number;
}

export interface OutboxRecord {
  id: string;
  kind: 'submission';
  payload: { clientId: string; term: string; meaning: string; explanationLanguage: string };
  attempts: number;
  nextAttemptAt: number;
}

export interface Snapshot {
  day: string;
  estimate: number;
  studied: number;
}

export type StoreName = 'cards' | 'reviews' | 'personal' | 'outbox' | 'snapshots' | 'meta';

const VERSION = 1;

function upgrade(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('reviews')) {
    const reviews = db.createObjectStore('reviews', { keyPath: 'id', autoIncrement: true });
    reviews.createIndex('day', 'day');
    reviews.createIndex('cardId', 'cardId');
  }
  if (!db.objectStoreNames.contains('personal')) db.createObjectStore('personal', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'day' });
  if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
}

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

function open(name: string, upgrader: (db: IDBDatabase) => void, version = VERSION): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name, version);
    r.onupgradeneeded = () => upgrader(r.result);
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    // Named so a fault record can tell it apart (decision 0116): another tab holds an older version open
    r.onblocked = () => reject(Object.assign(new Error('database blocked by another tab'), { name: 'BlockedError' }));
  });
}

export class UserDb {
  private constructor(readonly db: IDBDatabase) {}

  static async open(accountId: string): Promise<UserDb> {
    return new UserDb(await open(`fluent-user-${accountId}`, upgrade));
  }

  tx(stores: StoreName[], mode: IDBTransactionMode = 'readonly'): IDBTransaction {
    return this.db.transaction(stores, mode, { durability: 'strict' } as IDBTransactionOptions);
  }

  async all<T>(store: StoreName): Promise<T[]> {
    return req(this.tx([store]).objectStore(store).getAll()) as Promise<T[]>;
  }

  /** Only the reviews on this local study day, in primary-key order. The index already exists in schema v1. */
  async reviewsOn(day: string): Promise<ReviewRecord[]> {
    return req(this.tx(['reviews']).objectStore('reviews').index('day').getAll(day)) as Promise<ReviewRecord[]>;
  }

  /** How many different study days come after `day` in the review log, counting no further than `limit` */
  studyDaysAfter(day: string, limit: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const index = this.tx(['reviews']).objectStore('reviews').index('day');
      const cursor = index.openKeyCursor(IDBKeyRange.lowerBound(day, true), 'nextunique');
      let days = 0;
      cursor.onsuccess = () => {
        if (!cursor.result || ++days >= limit) return resolve(days);
        cursor.result.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    });
  }

  async get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
    return req(this.tx([store]).objectStore(store).get(key)) as Promise<T | undefined>;
  }

  async put(store: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
    const t = this.tx([store], 'readwrite');
    t.objectStore(store).put(value, key);
    await done(t);
  }

  async delete(store: StoreName, key: IDBValidKey): Promise<void> {
    const t = this.tx([store], 'readwrite');
    t.objectStore(store).delete(key);
    await done(t);
  }

  async meta<T>(key: string): Promise<T | undefined> {
    return this.get<T>('meta', key);
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.put('meta', value, key);
  }

  close(): void {
    this.db.close();
  }
}

/** Shell database: which account was last used on this device. Not personal study data. */
export interface LocalAccount {
  id: string;
  email: string;
  role: 'learner' | 'admin';
  signedInAt: number;
  locked: boolean;
}

let shell: Promise<IDBDatabase> | null = null;
function shellDb(): Promise<IDBDatabase> {
  shell ??= open('fluent-shell', (db) => {
    if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
  });
  return shell;
}

export async function readLocalAccount(): Promise<LocalAccount | undefined> {
  const db = await shellDb();
  return req(db.transaction('kv').objectStore('kv').get('account')) as Promise<LocalAccount | undefined>;
}

export async function writeLocalAccount(account: LocalAccount | null): Promise<void> {
  const db = await shellDb();
  const t = db.transaction('kv', 'readwrite');
  if (account) t.objectStore('kv').put(account, 'account');
  else t.objectStore('kv').delete('account');
  await done(t);
}
