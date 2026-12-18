/**
 * Account-scoped IndexedDB. Learning history lives here first: study reads and writes only this, with or without a
 * network, and progress sync keeps a copy on the server (decision 0114, which replaced 0002).
 * One database per account: fluent-user-<accountId>. A small shell database remembers the last account.
 */
import { LOCAL_DATA_SCHEMA } from '@fluent/shared/release';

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
  /**
   * Memory state after this review, as the phone that gave it computed it: the card's schedule while this is its most
   * recent review (decision 0115). Missing on reviews saved before sync until sync's first round fills it in; null when
   * that could not be known (its card was deleted), and such a review stays on this phone.
   */
  after?: MemoryState | null;
  /** Came from another phone through progress sync, so it is never sent back */
  remote?: true;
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
  /** The updatedAt that progress sync last queued: a record changed without it is queued again (decision 0114) */
  loggedAt?: number;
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
  /** When it was written; the latest of a day wins across phones (decision 0115). Older snapshots have none. */
  at?: number;
}

export type StoreName = 'cards' | 'reviews' | 'personal' | 'outbox' | 'snapshots' | 'meta';

const PERSONAL_STORE_VERSION = 2;

function upgrade(db: IDBDatabase, tx: IDBTransaction): void {
  if (!db.objectStoreNames.contains('cards')) db.createObjectStore('cards', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('reviews')) {
    const reviews = db.createObjectStore('reviews', { keyPath: 'id', autoIncrement: true });
    reviews.createIndex('day', 'day');
    reviews.createIndex('cardId', 'cardId');
  }
  if (!db.objectStoreNames.contains('personal')) {
    if (db.objectStoreNames.contains('mine')) tx.objectStore('mine').name = 'personal';
    else db.createObjectStore('personal', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'day' });
  if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
}

export function req<T>(request: IDBRequest<T>): Promise<T> {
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

function open(
  name: string,
  upgrader: (db: IDBDatabase, tx: IDBTransaction) => void,
  version?: number
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name, version);
    r.onupgradeneeded = () => upgrader(r.result, r.transaction!);
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    // Named so a fault record can tell it apart (decision 0116): another tab holds an older version open
    r.onblocked = () => {
      // The request stays queued. Do not change the library after reporting a failed launch.
      r.onupgradeneeded = () => r.transaction!.abort();
      reject(Object.assign(new Error('database blocked by another tab'), { name: 'BlockedError' }));
    };
  });
}

/** Ratings one read hands over: about 20 ms of the page on a phone four times slower than a laptop */
const REVIEWS_PART = 500;

export class UserDb {
  private constructor(readonly db: IDBDatabase) {}

  static async open(accountId: string): Promise<UserDb> {
    // Both layouts used version 1. Only bump the one that needs the rename:
    // older releases explicitly open version 1 on rollback (decision 0220).
    const name = `fluent-user-${accountId}`;
    const db = await open(name, upgrade);
    if (db.version > LOCAL_DATA_SCHEMA.readMax) {
      db.close();
      throw new DOMException('Newer library version', 'VersionError');
    }
    if (db.version === 1 && !db.objectStoreNames.contains('personal')) {
      db.close();
      return new UserDb(await open(name, upgrade, PERSONAL_STORE_VERSION));
    }
    return new UserDb(db);
  }

  tx(stores: StoreName[], mode: IDBTransactionMode = 'readonly'): IDBTransaction {
    return this.db.transaction(stores, mode, { durability: 'strict' } as IDBTransactionOptions);
  }

  async all<T>(store: StoreName): Promise<T[]> {
    return req(this.tx([store]).objectStore(store).getAll()) as Promise<T[]>;
  }

  /**
   * Every rating, in parts: a long history is tens of thousands of records, and one read hands them all over in a
   * single task that holds the page up for as long as that takes (tests/perf/progress-sync.mjs)
   */
  async allReviews(): Promise<ReviewRecord[]> {
    const all: ReviewRecord[] = [];
    let after = 0;
    for (;;) {
      const part = (await req(
        this.tx(['reviews']).objectStore('reviews').getAll(IDBKeyRange.lowerBound(after, true), REVIEWS_PART)
      )) as ReviewRecord[];
      for (const r of part) all.push(r);
      const last = part.at(-1);
      if (!last || part.length < REVIEWS_PART) return all;
      after = last.id!;
    }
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

  count(store: StoreName): Promise<number> {
    return req(this.tx([store]).objectStore(store).count());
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
  shell ??= open(
    'fluent-shell',
    (db) => {
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    },
    1
  );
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
