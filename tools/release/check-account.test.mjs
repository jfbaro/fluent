import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { clearCodeLimits, clearSavedProgress } from './check-account.mjs';

const migrations = new URL('../../worker/migrations/', import.meta.url);

/** A database with every migration, like a site's D1 */
function database() {
  const db = new DatabaseSync(':memory:');
  for (const name of readdirSync(migrations)
    .filter((file) => file.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(new URL(name, migrations), 'utf8'));
  return db;
}

describe('the staging check signs its test learner in at every deploy', () => {
  it('starts that learner’s own code counters afresh, so a day of many deploys never runs out of codes (R81)', () => {
    const db = database();
    const now = Date.now();
    const user = db.prepare(
      `INSERT INTO users (id, email, role, status, created_at, updated_at) VALUES (?, ?, 'learner', 'active', ${now}, ${now})`
    );
    user.run('check', 'site-check@example.com');
    user.run('other', 'someone@example.com');
    const challenge = db.prepare(
      `INSERT INTO otp_challenges (id, email_mac, user_id, code_mac, expires_at, created_at) VALUES (?, ?, ?, 'c', ${now}, ${now})`
    );
    challenge.run('1', 'mac-check', 'check');
    challenge.run('2', 'mac-other', 'other');
    const bucket = db.prepare(`INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ${now}, 10)`);
    const buckets = ['minute', 'hour', 'day'].flatMap((span) => [
      `code-address-${span}:mac-check`,
      `code-address-${span}:mac-other`
    ]);
    for (const name of [...buckets, 'code-network-hour:net', 'code-new-day:2026-12-14']) bucket.run(name);

    clearCodeLimits((sql) => db.exec(sql), 'site-check@example.com');

    const left = db
      .prepare('SELECT bucket FROM rate_limits ORDER BY bucket')
      .all()
      .map((row) => row.bucket);
    expect(left).toEqual([
      'code-address-day:mac-other',
      'code-address-hour:mac-other',
      'code-address-minute:mac-other',
      'code-network-hour:net',
      'code-new-day:2026-12-14'
    ]);
  });

  it('forgets that learner’s saved progress, so every check meets a new phone and a day of deploys never fills its plan (R162)', () => {
    const db = database();
    const now = Date.now();
    const user = db.prepare(
      `INSERT INTO users (id, email, role, status, created_at, updated_at) VALUES (?, ?, 'learner', 'active', ${now}, ${now})`
    );
    user.run('check', 'site-check@example.com');
    user.run('other', 'someone@example.com');
    const batch = db.prepare(
      `INSERT INTO progress_batches (user_id, seq, id, v, received_at, changes_count, changes) VALUES (?, ?, ?, 1, ${now}, 0, '[]')`
    );
    batch.run('check', 1, 'check-1');
    batch.run('check', 2, 'check-2');
    batch.run('other', 1, 'other-1');

    clearSavedProgress((sql) => db.exec(sql), 'site-check@example.com');

    const left = db
      .prepare('SELECT user_id, id FROM progress_batches ORDER BY user_id, seq')
      .all()
      .map((row) => `${row.user_id} ${row.id}`);
    expect(left).toEqual(['other other-1']);
    // The learner itself stays: only what it saved goes
    expect(db.prepare(`SELECT COUNT(*) AS n FROM users WHERE id = 'check'`).get().n).toBe(1);
  });
});
