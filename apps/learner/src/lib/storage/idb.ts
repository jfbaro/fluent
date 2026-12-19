/**
 * IndexedDB as promises, for the page and the service worker alike: this module touches no DOM. Each database
 * module (db.ts, usage-store.ts, the service worker's release records) opens its own database through it.
 */

/** The result of one request */
export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Resolves once a transaction is on disk; rejects if it failed or was aborted */
export function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
  });
}

/**
 * An opener that keeps one connection and shares it. It opens again after a failure or when another version asks for
 * the database, so one refused open (a full disk, a private window) does not refuse every later call.
 */
export function openOnce(
  name: string,
  version: number,
  upgrade: (db: IDBDatabase) => void
): () => Promise<IDBDatabase> {
  let opening: Promise<IDBDatabase> | null = null;
  return () =>
    (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => upgrade(request.result);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((err: unknown) => {
      opening = null;
      throw err;
    }));
}
