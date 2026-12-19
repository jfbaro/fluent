import { learnerStores } from './support/learner-store.mjs';
import { d1 } from './support/d1-sqlite.mjs';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { openSession } from '../../worker/src/sign-in/auth.ts';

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
    const backend = d1(db);
    const env = {
      SESSION_PEPPER: 'fixture'.repeat(6),
      DB: {
        ...backend,
        batch: async (statements) => {
          if (block) db.exec("UPDATE users SET status='blocked' WHERE id='one'");
          return backend.batch(statements);
        }
      }
    };
    env.LEARNERS = learnerStores(env);
    const store = env.LEARNERS.sql('one');
    for (const method of ['google', 'code']) {
      await expect(openSession(env, 'one', 1, method)).rejects.toMatchObject({ status: 401 });
      expect(db.prepare('SELECT status FROM users').get().status).toBe('blocked');
      expect(store.prepare('SELECT count(*) AS total FROM sessions').get().total).toBe(0);
      expect(db.prepare('SELECT count(*) AS total FROM sessions').get().total).toBe(0);
    }
    block = false;
    db.exec("UPDATE users SET status='invited'");
    for (const method of ['code', 'google']) expect(await openSession(env, 'one', 2, method)).toContain('HttpOnly');
    expect(db.prepare('SELECT status FROM users').get().status).toBe('active');
    expect(store.prepare('SELECT count(*) AS total FROM sessions').get().total).toBe(2);
    expect(db.prepare('SELECT count(*) AS total FROM sessions').get().total).toBe(0);
    env.LEARNERS.close();
  } finally {
    db.close();
  }
});
