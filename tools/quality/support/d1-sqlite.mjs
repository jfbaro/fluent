// The Worker's D1 database on SQLite, for tests that run Worker code against the real schema: every migration runs,
// and a small stand-in gives the Worker D1's prepare, bind, first, all, run and batch, with a batch run as one
// transaction. Node's own SQLite (node:sqlite), so no extra dependency.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

/** A SELECT, or a WITH whose statement after its tables is a SELECT */
const reads = (sql) =>
  /^\s*select\b/i.test(sql) || (/^\s*with\b/i.test(sql) && !/\)\s*(insert|update|delete|replace)\b/i.test(sql));

/**
 * D1's interface over a node:sqlite database. `counts.queries` counts the statements run, `counts.trips` how often the
 * Worker had to wait for the database: a batch is one.
 */
export function d1(db) {
  const counts = { queries: 0, trips: 0 };
  const run = (sql, args) => {
    counts.queries++;
    const statement = db.prepare(sql);
    if (reads(sql) || /returning/i.test(sql)) return { results: statement.all(...args), meta: {} };
    const info = statement.run(...args);
    return { results: [], meta: { changes: Number(info.changes) } };
  };
  const alone = (sql, args) => {
    counts.trips++;
    return run(sql, args);
  };
  const bound = (sql, args = []) => ({
    bind: (...values) => bound(sql, values),
    first: async () => alone(sql, args).results[0] ?? null,
    all: async () => alone(sql, args),
    run: async () => alone(sql, args),
    now: () => run(sql, args)
  });
  return {
    counts,
    prepare: (sql) => bound(sql),
    batch: async (statements) => {
      counts.trips++;
      db.exec('BEGIN');
      try {
        const results = statements.map((s) => s.now());
        db.exec('COMMIT');
        return results;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  };
}

/** An in-memory database with migrations applied through the requested number and a learner for each id in `learners` */
export function migratedDatabase(learners = [], through = Infinity) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const migrations = new URL('../../../worker/migrations/', import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((f) => f.endsWith('.sql') && Number(f.slice(0, 4)) <= through)
    .sort())
    db.exec(readFileSync(new URL(name, migrations), 'utf8'));
  for (const id of learners)
    db.exec(
      `INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES ('${id}','${id}@example.com','learner','active',0,0)`
    );
  return db;
}
