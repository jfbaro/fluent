/** Passkeys end to end through the Worker's router, on synthetic accounts and a key made of plain code (0534) */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../worker/src/index.ts';
import { LearnerStore } from '../../worker/src/learner-store/learner-store.ts';
import { openSession } from '../../worker/src/sign-in/auth.ts';
import { CONFIRM_MS } from '../../worker/src/sign-in/passkeys.ts';
import { cleanup } from '../../worker/src/operations/cleanup.ts';
import { passkey } from './support/authenticator.mjs';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';

const ORIGIN = 'https://fluent.example.com';
const STAGING = 'https://staging.fluent.example.com';
const DAY = 86_400_000;

/** One site: its own address, database and secrets */
function site(origin) {
  const db = migratedDatabase(['ana', 'ben', 'owner']);
  db.exec("UPDATE users SET role='admin' WHERE id='owner'");
  const env = {
    DB: d1(db),
    OTP_DELIVERY: 'dev-log',
    OTP_PEPPER: 'synthetic'.repeat(5),
    SESSION_PEPPER: 'test-only'.repeat(5),
    PUBLIC_ORIGIN: origin
  };
  env.LEARNERS = learnerStores(env);
  const api = async (path, { cookie = '', method = 'POST', body, from = origin, headers } = {}) => {
    const request = new Request(`${from}/api/v1/${path}`, {
      method,
      headers: { origin: from, cookie, ...headers },
      body: body && JSON.stringify(body)
    });
    const response = await worker.fetch(request, env);
    return {
      status: response.status,
      body: await response.json(),
      cookie: response.headers.get('Set-Cookie')?.split(';')[0]
    };
  };
  return {
    db,
    env,
    api,
    phone: async (id, method = 'google') => (await openSession(env, id, Date.now(), method)).split(';')[0],
    async make(cookie, key, over) {
      const { body: options } = await api('passkeys/options', { cookie });
      return api('passkeys', { cookie, body: { answer: await key.create(options, over) } });
    },
    async signIn(key, over) {
      const { body: options } = await api('auth/passkey/options');
      return api('auth/passkey', { body: { answer: await key.sign(options, over) } });
    },
    list: (cookie) => api('passkeys', { cookie, method: 'GET' }),
    remove: (cookie, id) => api(`passkeys/${id}`, { cookie, method: 'DELETE' }),
    close() {
      env.LEARNERS.close();
      db.close();
    }
  };
}

let home;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  home = site(ORIGIN);
});
afterEach(() => {
  vi.useRealTimers();
  home.close();
});

describe('signing in with a passkey', () => {
  it('a key made by a signed-in account opens new sessions of that account, with no address asked for', async () => {
    const key = await passkey({ origin: ORIGIN, counts: true });
    const ana = await home.phone('ana', 'code');
    const made = await home.make(ana, key);
    expect(made.status).toBe(200);
    expect(made.body.passkeys).toMatchObject([{ id: key.id, name: 'Google Password Manager', lastUsedAt: null }]);
    await home.api('auth/logout', { cookie: ana });
    const cookies = new Set();
    for (let visit = 0; visit < 2; visit++) {
      const opened = await home.signIn(key);
      expect(opened.status).toBe(200);
      expect(opened.body.user).toMatchObject({ id: 'ana', email: 'ana@example.com' });
      expect((await home.api('me', { cookie: opened.cookie, method: 'GET' })).body.user.id).toBe('ana');
      cookies.add(opened.cookie);
      await home.api('auth/logout', { cookie: opened.cookie });
    }
    expect(cookies.size).toBe(2);
    expect(home.db.prepare('SELECT sign_count FROM passkeys').get().sign_count).toBe(2);
  });

  it('the question names no account and asks the device to verify the person', async () => {
    const { body } = await home.api('auth/passkey/options');
    expect(body).toMatchObject({ rpId: 'fluent.example.com', userVerification: 'required' });
    expect(body.allowCredentials ?? []).toEqual([]);
  });

  it.each([
    ['another site', { origin: 'https://evil.example' }],
    ['a page inside the same domain', { origin: 'https://other.fluent.example.com' }],
    ['a key of another site name', { site: 'example.com' }],
    ['a device that did not verify the person', { verified: false }],
    ['an answer meant for making a key', { type: 'webauthn.create' }],
    ['a phone that files the key under another account', { handle: 'c29tZW9uZS1lbHNl' }]
  ])('refuses an answer from %s', async (_, over) => {
    const key = await passkey({ origin: ORIGIN });
    await home.make(await home.phone('ana'), key);
    const refused = await home.signIn(key, over);
    expect(refused).toMatchObject({ status: 401, body: { error: 'PASSKEY_REFUSED' }, cookie: undefined });
    expect((await home.signIn(key)).status).toBe(200);
  });

  it('refuses a signature of another key, and a use count that went back', async () => {
    const key = await passkey({ origin: ORIGIN, counts: true });
    await home.make(await home.phone('ana'), key);
    const { privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    expect((await home.signIn(key, { privateKey })).status).toBe(401);
    expect((await home.signIn(key, { count: 7 })).status).toBe(200);
    expect((await home.signIn(key, { count: 7 })).body.error).toBe('PASSKEY_REFUSED');
    expect((await home.signIn(key, { count: 8 })).status).toBe(200);
  });

  it('each question is answered once, within five minutes, and only if this site asked it', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.make(await home.phone('ana'), key);
    const { body: options } = await home.api('auth/passkey/options');
    const answer = await key.sign(options);
    expect((await home.api('auth/passkey', { body: { answer } })).status).toBe(200);
    expect(await home.api('auth/passkey', { body: { answer } })).toMatchObject({
      status: 410,
      body: { error: 'PASSKEY_EXPIRED' }
    });
    expect((await home.signIn(key, { challenge: 'aW52ZW50ZWQ' })).status).toBe(410);
    const late = await home.api('auth/passkey/options');
    vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
    expect((await home.api('auth/passkey', { body: { answer: await key.sign(late.body) } })).status).toBe(410);
    // A wrong answer spends its question too: guessing never gets a second try at it
    const again = await home.api('auth/passkey/options');
    const wrong = await key.sign(again.body, { verified: false });
    expect((await home.api('auth/passkey', { body: { answer: wrong } })).status).toBe(401);
    expect((await home.api('auth/passkey', { body: { answer: await key.sign(again.body) } })).status).toBe(410);
  });

  it('a question asked to make a key never signs in, nor the other way round', async () => {
    const key = await passkey({ origin: ORIGIN });
    const ana = await home.phone('ana');
    await home.make(ana, key);
    const { body: making } = await home.api('passkeys/options', { cookie: ana });
    const answer = await key.sign({ ...making, rpId: making.rp.id });
    expect((await home.api('auth/passkey', { body: { answer } })).status).toBe(410);
    const { body: entering } = await home.api('auth/passkey/options');
    const other = await passkey({ origin: ORIGIN });
    const made = await other.create({ ...making, challenge: entering.challenge });
    expect((await home.api('passkeys', { cookie: ana, body: { answer: made } })).status).toBe(410);
  });

  it('answers a malformed request without a fault', async () => {
    for (const answer of [undefined, null, {}, { response: { clientDataJSON: 'bnVsbA' } }, { response: 7 }]) {
      const reply = await home.api('auth/passkey', { body: { answer } });
      expect(reply).toMatchObject({ status: 400, body: { error: 'INVALID_REQUEST' } });
    }
  });

  it('a blocked account stays out, and the sign-in counters hold no one’s name', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.make(await home.phone('ana'), key);
    await home.signIn(key);
    home.db.exec("UPDATE users SET status='blocked' WHERE id='ana'");
    expect(await home.signIn(key)).toMatchObject({ status: 403, body: { error: 'PASSKEY_BLOCKED' } });
    expect(home.db.prepare("SELECT status FROM users WHERE id='ana'").get().status).toBe('blocked');
    const events = home.db.prepare('SELECT event,count FROM security_days ORDER BY event').all();
    expect(events.map((e) => `${e.event} ${e.count}`)).toEqual([
      'passkey.created 1',
      'passkey.refused 1',
      'passkey.signedIn 1'
    ]);
  });

  it('one network can ask for only so many questions in an hour', async () => {
    const headers = { 'X-Fluent-Test-Network': 'passkey-flood' };
    const replies = [];
    for (let i = 0; i < 61; i++) replies.push((await home.api('auth/passkey/options', { headers })).status);
    expect(replies.filter((status) => status === 200)).toHaveLength(60);
    expect(replies.at(-1)).toBe(429);
  });
});

describe('staging and production', () => {
  it('a key of one site never opens the other, though one address is inside the other', async () => {
    const staging = site(STAGING);
    const key = await passkey({ origin: ORIGIN });
    await home.make(await home.phone('ana'), key);
    // Staging holds no such key, so it cannot name the account
    expect((await staging.signIn(key, { origin: STAGING })).body.error).toBe('PASSKEY_UNKNOWN');
    // A page on staging may ask a phone for production's key: production refuses the address it was asked on
    expect((await home.signIn(key, { origin: STAGING })).body.error).toBe('PASSKEY_REFUSED');
    staging.close();
  });

  it('is offered only at the address the site is known by, and never at a bare number', async () => {
    const at = async (env, address) => (await worker.fetch(new Request(`${address}/api/v1/auth/options`), env)).json();
    expect((await at(home.env, ORIGIN)).passkeys).toBe(true);
    expect((await at(home.env, 'https://fluent.example.workers.dev')).passkeys).toBe(false);
    const local = { ...home.env, PUBLIC_ORIGIN: undefined };
    expect((await at(local, 'http://localhost:8787')).passkeys).toBe(true);
    expect((await at(local, 'http://127.0.0.1:8787')).passkeys).toBe(false);
    expect((await home.api('auth/passkey/options', { from: 'https://fluent.example.workers.dev' })).status).toBe(404);
  });
});

describe('the keys of an account', () => {
  it('making and removing one needs a sign-in from the last ten minutes', async () => {
    const key = await passkey({ origin: ORIGIN });
    const ana = await home.phone('ana');
    await home.make(ana, key);
    expect((await home.list(ana)).body.confirmed).toBe(true);
    vi.setSystemTime(Date.now() + CONFIRM_MS);
    expect((await home.list(ana)).body).toMatchObject({ confirmed: false, passkeys: [{ id: key.id }] });
    for (const reply of [await home.api('passkeys/options', { cookie: ana }), await home.remove(ana, key.id)])
      expect(reply).toMatchObject({ status: 403, body: { error: 'CONFIRM_ACCOUNT' } });
    // Using the app does not count as proving who is using it; signing in again does, with the key too
    await home.api('me', { cookie: ana, method: 'GET' });
    expect((await home.list(ana)).body.confirmed).toBe(false);
    const again = await home.signIn(key);
    expect((await home.list(again.cookie)).body.confirmed).toBe(true);
  });

  it('a session from before passkeys has to sign in again first', async () => {
    const ana = await home.phone('ana');
    home.env.LEARNERS.sql('ana').exec('UPDATE sessions SET proved_at=NULL');
    expect((await home.list(ana)).body).toEqual({ passkeys: [], confirmed: false });
    expect((await home.api('passkeys/options', { cookie: ana })).status).toBe(403);
  });

  it('nobody sees, removes or answers for the keys of someone else', async () => {
    const key = await passkey({ origin: ORIGIN });
    const [ana, ben] = [await home.phone('ana'), await home.phone('ben')];
    await home.make(ana, key);
    expect((await home.list(ben)).body.passkeys).toEqual([]);
    await home.remove(ben, key.id);
    expect((await home.list(ana)).body.passkeys).toHaveLength(1);
    const { body: options } = await home.api('passkeys/options', { cookie: ana });
    const other = await passkey({ origin: ORIGIN });
    const answer = await other.create(options);
    expect((await home.api('passkeys', { cookie: ben, body: { answer } })).status).toBe(410);
    // The same key offered by a second account stays with the first
    expect(await home.make(ben, key)).toMatchObject({ status: 409, body: { error: 'PASSKEY_EXISTS' } });
    expect((await home.signIn(key, { handle: options.user.id })).body.user.id).toBe('ana');
    for (const [path, method] of [
      ['passkeys', 'GET'],
      ['passkeys', 'POST'],
      ['passkeys/options', 'POST'],
      [`passkeys/${key.id}`, 'DELETE']
    ])
      expect((await home.api(path, { method })).status, `${method} ${path}`).toBe(401);
  });

  it('removing a key ends it, and the other sessions it opened, but not the one in use', async () => {
    const [kept, lost] = [await passkey({ origin: ORIGIN }), await passkey({ origin: ORIGIN })];
    const ana = await home.phone('ana');
    await home.make(ana, kept);
    await home.make(ana, lost);
    const lostPhone = await home.signIn(lost);
    const keptPhone = await home.signIn(kept);
    const reply = await home.remove(ana, lost.id);
    expect(reply.body.passkeys.map((k) => k.id)).toEqual([kept.id]);
    const status = async (cookie) => (await home.api('me', { cookie, method: 'GET' })).status;
    expect(await status(lostPhone.cookie)).toBe(401);
    expect(await status(keptPhone.cookie)).toBe(200);
    expect(await status(ana)).toBe(200);
    expect(await home.signIn(lost)).toMatchObject({ status: 401, body: { error: 'PASSKEY_UNKNOWN' } });
    // A lost answer is asked for again, and a phone may remove the key it signed in with
    expect((await home.remove(ana, lost.id)).status).toBe(200);
    expect((await home.remove(keptPhone.cookie, kept.id)).body.passkeys).toEqual([]);
    expect(await status(keptPhone.cookie)).toBe(200);
  });

  it('a key removed while its answer is being checked opens nothing', async () => {
    const key = await passkey({ origin: ORIGIN });
    const ana = await home.phone('ana');
    await home.make(ana, key);
    const { batch } = home.env.DB;
    home.env.DB.batch = async (statements) => {
      home.db.exec('DELETE FROM passkeys');
      return batch(statements);
    };
    expect((await home.signIn(key)).status).toBe(401);
    const opened = home.env.LEARNERS.sql('ana').prepare("SELECT count(*) AS n FROM sessions WHERE via='passkey'").get();
    expect(opened.n).toBe(0);
  });

  it.each([
    ['another site', { origin: 'https://evil.example' }, 400],
    ['a device that did not verify the person', { verified: false }, 400],
    ['an invented question', { challenge: 'aW52ZW50ZWQ' }, 410]
  ])('keeps no key made for %s', async (_, over, status) => {
    const ana = await home.phone('ana');
    expect((await home.make(ana, await passkey({ origin: ORIGIN }), over)).status).toBe(status);
    expect((await home.list(ana)).body.passkeys).toEqual([]);
  });

  it('keeps at most ten, and tells the device which it already holds', async () => {
    const ana = await home.phone('ana');
    for (let i = 0; i < 9; i++) await home.make(ana, await passkey({ origin: ORIGIN }));
    const questions = await Promise.all([1, 2].map(() => home.api('passkeys/options', { cookie: ana })));
    expect(questions[0].body.excludeCredentials).toHaveLength(9);
    const saves = [];
    for (const { body } of questions) {
      const key = await passkey({ origin: ORIGIN });
      saves.push((await home.api('passkeys', { cookie: ana, body: { answer: await key.create(body) } })).status);
    }
    expect(saves).toEqual([200, 409]);
    expect((await home.api('passkeys/options', { cookie: ana })).body.error).toBe('PASSKEY_LIMIT');
  });

  it('says nothing about the account in what the phone files the key under', async () => {
    const { body } = await home.api('passkeys/options', { cookie: await home.phone('ana') });
    expect(body).toMatchObject({
      rp: { id: 'fluent.example.com' },
      attestation: 'none',
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
    });
    expect(atob(body.user.id.replaceAll('-', '+').replaceAll('_', '/'))).toMatch(/^[0-9a-f]{32}$/);
  });

  it('a deleted account takes its keys with it, and old questions are cleaned up', async () => {
    const key = await passkey({ origin: ORIGIN });
    const ana = await home.phone('ana');
    await home.make(ana, key);
    await home.api('passkeys/options', { cookie: ana });
    await home.api('auth/passkey/options');
    home.db.exec("DELETE FROM users WHERE id='ana'");
    const count = (table) => home.db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
    expect([count('passkeys'), count('passkey_challenges')]).toEqual([0, 1]);
    vi.setSystemTime(Date.now() + 2 * DAY);
    await cleanup(home.env, Date.now(), true);
    expect(count('passkey_challenges')).toBe(0);
  });
});

describe('an account from before passkeys', () => {
  it('keeps its open sessions when its store learns about them', async () => {
    const ana = await home.phone('ana');
    const { storage, db } = home.env.LEARNERS.get('ana');
    // The store as the release before left it
    db.exec('ALTER TABLE sessions DROP COLUMN proved_at');
    db.exec('ALTER TABLE sessions DROP COLUMN key_id');
    db.exec('DELETE FROM versions WHERE version=5');
    new LearnerStore({ storage, blockConcurrencyWhile: (fn) => fn() }, home.env);
    expect((await home.api('me', { cookie: ana, method: 'GET' })).body.user.id).toBe('ana');
    expect((await home.list(ana)).body.confirmed).toBe(false);
    const again = await home.phone('ana');
    expect((await home.make(again, await passkey({ origin: ORIGIN }))).status).toBe(200);
  });
});

describe('Admin', () => {
  it('stays closed to a session the learner app’s passkey opened, even in the owner’s emergency window', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.make(await home.phone('owner'), key);
    const { cookie } = await home.signIn(key);
    expect((await home.api('me', { cookie, method: 'GET' })).body.user).toMatchObject({ role: 'admin' });
    const admin = async () => (await home.api('admin/overview', { cookie, method: 'GET' })).body.error;
    expect(await admin()).toBe('ADMIN_NEEDS_GOOGLE');
    home.db
      .prepare("INSERT OR REPLACE INTO app_settings(key,value,updated_at) VALUES('adminCodesUntil',?,0)")
      .run(String(Date.now() + DAY));
    expect(await admin()).toBe('ADMIN_NEEDS_GOOGLE');
  });
});
