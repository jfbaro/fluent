import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openSession } from '../../worker/src/auth.ts';

// Run the sign-in statements on the real schema. The block commits just before D1 runs the session batch.
it('a block that wins the race with sign-in stays in force for both methods (R64)', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const migrations = new URL('../../worker/migrations/', import.meta.url);
    for (const name of readdirSync(migrations)
      .filter((f) => f.endsWith('.sql'))
      .sort())
      db.exec(readFileSync(new URL(name, migrations), 'utf8'));
    db.exec(
      "INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES ('one','test@example.com','learner','invited',0,0)"
    );
    let block = true;
    const env = {
      SESSION_PEPPER: 'fixture'.repeat(6),
      DB: {
        prepare: (sql) => ({
          bind:
            (...values) =>
            () => ({ meta: db.prepare(sql).run(...values) })
        }),
        batch: async (statements) => {
          if (block) db.exec("UPDATE users SET status='blocked' WHERE id='one'");
          db.exec('BEGIN');
          const result = statements.map((run) => run());
          db.exec('COMMIT');
          return result;
        }
      }
    };
    for (const method of ['google', 'code']) {
      await expect(openSession(env, 'one', 1, method)).rejects.toMatchObject({ status: 401 });
      expect(db.prepare('SELECT status FROM users').get().status).toBe('blocked');
      expect(db.prepare('SELECT count(*) AS total FROM sessions').get().total).toBe(0);
    }
    block = false;
    db.exec("UPDATE users SET status='invited'");
    for (const method of ['code', 'google']) expect(await openSession(env, 'one', 2, method)).toContain('HttpOnly');
    expect(db.prepare('SELECT status FROM users').get().status).toBe('active');
    expect(db.prepare('SELECT count(*) AS total FROM sessions').get().total).toBe(2);
  } finally {
    db.close();
  }
});
