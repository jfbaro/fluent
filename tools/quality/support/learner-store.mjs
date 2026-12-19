// SQLite and a serial input gate per named object. The browser tests use local workerd.
import { DatabaseSync } from 'node:sqlite';
import { LearnerStore } from '../../../worker/src/learner-store/learner-store.ts';

export function learnerStores(env) {
  const objects = new Map();
  function open(id) {
    if (objects.has(id)) return objects.get(id);
    const db = new DatabaseSync(':memory:');
    const sql = {
      exec(query, ...args) {
        const result = db.prepare(query).all(...args);
        return {
          toArray: () => result,
          one() {
            if (result.length !== 1) throw Error('Expected one result');
            return result[0];
          },
          [Symbol.iterator]: () => result.values()
        };
      }
    };
    const storage = {
      sql,
      sync: async () => {},
      setAlarm: async (at) => {
        storage.alarm = at;
      },
      transactionSync(fn) {
        db.exec('BEGIN');
        try {
          const result = fn();
          db.exec('COMMIT');
          return result;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      },
      async deleteAll() {
        db.close();
        objects.delete(id);
      }
    };
    const instance = new LearnerStore({ storage, blockConcurrencyWhile: async (fn) => fn() }, env);
    let queue = Promise.resolve();
    const store = {
      db,
      storage,
      instance,
      fetch(url, init) {
        const request = new Request(url, { ...init, duplex: 'half' });
        const response = queue.then(() => instance.fetch(request));
        queue = response.catch(() => {});
        return response;
      }
    };
    objects.set(id, store);
    return store;
  }
  return {
    idFromName: (id) => id,
    get: open,
    sql: (id) => open(id).db,
    close() {
      for (const { db } of objects.values()) db.close();
      objects.clear();
    }
  };
}
