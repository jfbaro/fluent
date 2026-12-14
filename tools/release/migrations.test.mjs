import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const migrations = new URL('../../worker/migrations/', import.meta.url);
const names = readdirSync(migrations)
  .filter((file) => file.endsWith('.sql'))
  .sort();
const apply = (db, name) => db.exec(readFileSync(new URL(name, migrations), 'utf8'));

describe('D1 migrations', () => {
  it('remove the exception text that usage statistics kept before decision 0069, and keep the counts', () => {
    const db = new DatabaseSync(':memory:');
    const errorText = names.indexOf('0008_usage_days_without_error_text.sql');
    expect(errorText).toBeGreaterThan(0);
    for (const name of names.slice(0, errorText)) apply(db, name);
    const now = Date.now();
    db.prepare(
      `INSERT INTO users (id, email, role, status, created_at, updated_at) VALUES ('u1', 'learner@example.com', 'learner', 'active', ?, ?)`
    ).run(now, now);
    const day = (errors) =>
      JSON.stringify({
        schema: 1,
        day: '2026-12-01',
        counters: { 'error.js': 3, 'session.count': 1 },
        timings: {},
        context: {},
        errors
      });
    const insert = db.prepare(
      `INSERT INTO usage_days (user_id, install_id, day, revision, received_at, data) VALUES ('u1', ?, '2026-12-01', 1, ?, ?)`
    );
    insert.run('with-text', now, day([{ message: 'note-private person@example.com', source: 'app.js:1:2', count: 3 }]));
    insert.run('without', now, day([]));

    for (const name of names.slice(errorText)) apply(db, name);

    const rows = db.prepare(`SELECT install_id, data FROM usage_days ORDER BY install_id`).all();
    expect(rows.map((r) => r.install_id)).toEqual(['with-text', 'without']);
    for (const row of rows) {
      const data = JSON.parse(row.data);
      expect(data.errors).toEqual([]);
      expect(data.counters).toEqual({ 'error.js': 3, 'session.count': 1 });
      expect(row.data).not.toMatch(/note-private|person@|app\.js/);
    }
  });
});
