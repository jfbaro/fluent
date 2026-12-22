/**
 * One tap, one read, even when the screen opens before the read finishes. A visit is the router's
 * new Route object. Going back to the same URL, switching accounts or rating another card all need
 * a fresh read. Neither the result nor the database travels in browser history.
 */
export function tabRead<Db extends object, Data>(read: (db: Db) => Promise<Data>) {
  const initial = new WeakMap<object, { db: Db; revision: number; ready: Promise<Data> }>();
  return {
    prepare(db: Db, revision: number) {
      const ready = read(db);
      return {
        ready,
        attach(visit: object) {
          initial.set(visit, { db, revision, ready });
        }
      };
    },
    take(visit: object, db: Db, revision: number) {
      const first = initial.get(visit);
      initial.delete(visit);
      return first?.db === db && first.revision === revision ? first.ready : read(db);
    }
  };
}
