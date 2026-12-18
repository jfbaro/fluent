// Local stand-in for the Analytics Engine binding and SQL API. Run the actual
// grouping query with SQLite, translating only the clock and output format.
import { DatabaseSync } from 'node:sqlite';
export function connectAnalytics(env) {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE fluent_staging_admin (timestamp INTEGER,index1 TEXT,double1 REAL,double2 REAL,blob1 TEXT,_sample_interval INTEGER)'
  );
  db.aggregate('argMax', {
    start: null,
    step: (state, body, at) => (!state || JSON.parse(state).at < at ? JSON.stringify({ body, at }) : state),
    result: (state) => JSON.parse(state).body
  });
  env.ADMIN_DATASET = 'fluent_staging_admin';
  env.ANALYTICS_ACCOUNT_ID = 'a'.repeat(32);
  env.ANALYTICS_TOKEN = 'fixture';
  env.ADMIN_ANALYTICS = {
    writeDataPoint({ indexes: [scope], doubles: [at, part], blobs: [body] }) {
      db.prepare('INSERT INTO fluent_staging_admin VALUES(?,?,?,?,?,1)').run(at, scope, at, part, body);
    }
  };
  const requests = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    requests.push({ url, init });
    const sql = init.body.replace("NOW() - INTERVAL '1' DAY", '?').replace(' FORMAT JSON', '');
    return Response.json({ data: db.prepare(sql).all(Date.now() - 86400000) });
  };
  return {
    db,
    requests,
    close() {
      globalThis.fetch = original;
      db.close();
    }
  };
}
