// SQLite and a serial input gate per named object. The browser tests use local workerd.
import { DatabaseSync } from 'node:sqlite';
import { LearnerStore } from '../../../worker/src/learner-store/learner-store.ts';
import { UsageTally } from '../../../worker/src/usage/usage-tally.ts';

/** A Durable Object namespace of `Class`, each object with its own SQLite database */
function objects(Class, env) {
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
      alarm: null,
      alarmsSet: 0,
      getAlarm: async () => storage.alarm,
      setAlarm: async (at) => {
        storage.alarm = at;
        storage.alarmsSet++;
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
    const start = () => new Class({ storage, blockConcurrencyWhile: async (fn) => fn() }, env);
    let queue = Promise.resolve();
    const inTurn = (work) => {
      const result = queue.then(work);
      queue = result.catch(() => {});
      return result;
    };
    const object = {
      db,
      storage,
      instance: start(),
      /** A new instance on the same storage, as after an eviction or a deploy */
      restart: () => (object.instance = start()),
      fetch(url, init) {
        const request = new Request(url, { ...init, duplex: 'half' });
        return inTurn(() => object.instance.fetch(request));
      },
      /** Runs the alarm if its time has come */
      ring: (now) =>
        inTurn(async () => {
          if (storage.alarm === null || storage.alarm > now) return false;
          storage.alarm = null;
          await object.instance.alarm();
          return true;
        })
    };
    objects.set(id, object);
    return object;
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

/** The learner stores of `env`, which also receives the tally they send their usage changes to (0570) */
export function learnerStores(env) {
  env.USAGE_TALLY ??= objects(UsageTally, env);
  return objects(LearnerStore, env);
}
