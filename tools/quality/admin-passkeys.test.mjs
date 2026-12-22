/** The admin's passkeys end to end through the Worker's router: who may make one, and what it opens (0535) */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIRM_MS } from '../../worker/src/sign-in/passkeys.ts';
import { passkey } from './support/authenticator.mjs';
import { site } from './support/passkey-site.mjs';

const ORIGIN = 'https://fluent.example.com';

let home, google;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  home = site(ORIGIN);
  google = await home.phone('owner');
});
afterEach(() => {
  vi.useRealTimers();
  home.close();
});

/** What the admin answers a session: 'open', or why not */
const admin = async (cookie, path = 'admin/overview', method = 'GET', body) => {
  const answer = await home.api(path, { cookie, method, body });
  return answer.status < 300 ? 'open' : answer.body.error;
};
const later = (ms) => vi.setSystemTime(Date.now() + ms);
const audit = () =>
  home.db.prepare("SELECT actor, action, detail FROM audit_events WHERE action LIKE 'passkey.%' ORDER BY id").all();
const setRole = (role, id = 'ben') =>
  home.api(`admin/users/${id}`, { cookie: google, method: 'PATCH', body: { role } });

describe('signing in to the admin with a passkey', () => {
  it('a key made after Google opens the admin in new sessions, twice, with no address asked for', async () => {
    const key = await passkey({ origin: ORIGIN, counts: true });
    const made = await home.admin.make(google, key);
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({ confirmed: true, passkeys: [{ id: key.id, lastUsedAt: null }] });
    await home.api('auth/logout', { cookie: google });

    for (const turn of [1, 2]) {
      later(3_600_000);
      const back = await home.admin.signIn(key);
      expect(back.status, `turn ${turn}`).toBe(200);
      expect(back.body.user).toMatchObject({ id: 'owner', role: 'admin' });
      expect(await admin(back.cookie)).toBe('open');
      expect((await home.api('me', { cookie: back.cookie, method: 'GET' })).body.adminAccess).toBe(true);
      expect((await home.admin.list(back.cookie)).body.passkeys[0].lastUsedAt).toBe(Date.now());
      await home.api('auth/logout', { cookie: back.cookie });
      expect(await admin(back.cookie)).toBe('SIGNED_OUT');
    }
  });

  it('keeps the two apps’ keys apart, both ways, for one person who has both', async () => {
    const learners = await passkey({ origin: ORIGIN });
    const admins = await passkey({ origin: ORIGIN });
    await home.make(google, learners);
    await home.admin.make(google, admins);
    expect((await home.list(google)).body.passkeys.map((k) => k.id)).toEqual([learners.id]);
    expect((await home.admin.list(google)).body.passkeys.map((k) => k.id)).toEqual([admins.id]);

    expect((await home.admin.signIn(learners)).body.error).toBe('PASSKEY_OTHER_APP');
    expect((await home.signIn(admins)).body.error).toBe('PASSKEY_OTHER_APP');

    // Neither list removes the other's
    await home.remove(google, admins.id);
    await home.admin.remove(google, learners.id);
    expect(home.db.prepare('SELECT count(*) AS n FROM passkeys').get().n).toBe(2);
  });

  it('a question of one app is never answered in the other', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.admin.make(google, key);
    const { body: options } = await home.api('auth/passkey/options');
    const crossed = await home.api('auth/admin-passkey', { body: { answer: await key.sign(options) } });
    expect(crossed.body.error).toBe('PASSKEY_EXPIRED');
    const { body: making } = await home.api('passkeys/options', { cookie: google });
    const kept = await home.api('admin/passkeys', {
      cookie: google,
      body: { answer: await (await passkey({ origin: ORIGIN })).create(making) }
    });
    expect(kept.body.error).toBe('PASSKEY_EXPIRED');
  });

  it('gives the two keys different owners on the device, and marks the admin’s', async () => {
    const user = async (path) => (await home.api(path, { cookie: google })).body.user;
    const [learner, owner] = [await user('passkeys/options'), await user('admin/passkeys/options')];
    expect(owner.id).not.toBe(learner.id);
    expect([learner.name, owner.name]).toEqual(['owner@example.com', 'owner@example.com (Admin)']);
  });

  it('stays closed to a session the learner app’s passkey opened, even in the emergency window', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.make(google, key);
    const { cookie } = await home.signIn(key);
    expect((await home.api('me', { cookie, method: 'GET' })).body.user).toMatchObject({ role: 'admin' });
    for (const open of [() => undefined, home.breakGlass]) {
      open();
      expect(await admin(cookie)).toBe('ADMIN_NEEDS_GOOGLE');
      expect(await admin(cookie, 'admin/passkeys/options', 'POST')).toBe('ADMIN_NEEDS_GOOGLE');
    }
  });
});

describe('making and removing the admin’s passkeys', () => {
  it('the first is made after Google in the last ten minutes, by an administrator only', async () => {
    const options = (cookie) => admin(cookie, 'admin/passkeys/options', 'POST');
    expect(await options('')).toBe('SIGNED_OUT');
    expect(await options(await home.phone('ana'))).toBe('FORBIDDEN');
    expect(await options(await home.phone('owner', 'code'))).toBe('ADMIN_NEEDS_GOOGLE');
    later(CONFIRM_MS);
    expect(await options(google)).toBe('CONFIRM_ACCOUNT');
    // Being used, or read, does not make a sign-in recent again
    expect((await home.admin.list(google)).body.confirmed).toBe(false);
    expect(await options(google)).toBe('CONFIRM_ACCOUNT');
    expect(await options(await home.phone('owner'))).toBe('open');
  });

  it('an emergency session never makes one, though it can remove one that was lost', async () => {
    const lost = await passkey({ origin: ORIGIN });
    await home.admin.make(google, lost);
    home.breakGlass();
    const code = await home.phone('owner', 'code');
    expect(await admin(code)).toBe('open');
    expect(await admin(code, 'admin/passkeys/options', 'POST')).toBe('CONFIRM_WITH_GOOGLE');
    // Nor with the answer to a question asked under Google
    const { body: options } = await home.api('admin/passkeys/options', { cookie: google });
    const key = await passkey({ origin: ORIGIN });
    const answer = await key.create(options);
    expect(await admin(code, 'admin/passkeys', 'POST', { answer })).toBe('CONFIRM_WITH_GOOGLE');
    expect((await home.admin.remove(code, lost.id)).body.passkeys).toEqual([]);
    expect((await home.admin.signIn(lost)).body.error).toBe('PASSKEY_UNKNOWN');
  });

  it('another is made after Google or after a key of the admin, while one is left', async () => {
    const [first, second] = await Promise.all([1, 2].map(() => passkey({ origin: ORIGIN })));
    await home.admin.make(google, first);
    const { cookie } = await home.admin.signIn(first);
    expect((await home.admin.make(cookie, second)).body.passkeys).toHaveLength(2);
    later(CONFIRM_MS);
    expect(await admin(cookie, 'admin/passkeys/options', 'POST')).toBe('CONFIRM_ACCOUNT');

    const again = (await home.admin.signIn(first)).cookie;
    await home.admin.remove(again, second.id);
    await home.admin.remove(again, first.id);
    expect(await admin(again, 'admin/passkeys/options', 'POST')).toBe('CONFIRM_WITH_GOOGLE');
  });

  it('removing one ends the admin sessions it opened elsewhere, and Google still opens the admin', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.admin.make(google, key);
    const [here, elsewhere] = [(await home.admin.signIn(key)).cookie, (await home.admin.signIn(key)).cookie];
    expect((await home.admin.remove(here, key.id)).body.passkeys).toEqual([]);
    expect(await admin(elsewhere)).toBe('SIGNED_OUT');
    expect(await admin(here)).toBe('open');
    expect((await home.admin.signIn(key)).body.error).toBe('PASSKEY_UNKNOWN');
    expect(await admin(await home.phone('owner'))).toBe('open');
  });

  it('writes both to the audit trail, with who and which key and nothing else', async () => {
    const key = await passkey({ origin: ORIGIN });
    await home.admin.make(google, key);
    await home.admin.remove(google, key.id);
    await home.make(google, await passkey({ origin: ORIGIN }));
    expect(audit()).toEqual(
      ['passkey.create', 'passkey.remove'].map((action) => ({
        actor: 'owner@example.com',
        action,
        detail: JSON.stringify({ id: key.id })
      }))
    );
  });
});

describe('losing the administrator role', () => {
  let key, theirs;
  beforeEach(async () => {
    await setRole('admin');
    key = await passkey({ origin: ORIGIN });
    await home.admin.make(await home.phone('ben'), key);
    theirs = (await home.admin.signIn(key)).cookie;
    expect(await admin(theirs)).toBe('open');
  });

  it('ends the keys and the sessions they opened, for good: being made one again starts from Google', async () => {
    const learners = await passkey({ origin: ORIGIN });
    const phone = await home.phone('ben');
    await home.make(phone, learners);
    expect((await setRole('learner')).status).toBe(200);
    expect(await admin(theirs)).toBe('SIGNED_OUT');
    expect((await home.admin.signIn(key)).body.error).toBe('PASSKEY_UNKNOWN');
    // The learner app goes on as it was
    expect((await home.api('me', { cookie: phone, method: 'GET' })).status).toBe(200);
    expect((await home.signIn(learners)).status).toBe(200);

    await setRole('admin');
    expect(await admin(theirs)).toBe('SIGNED_OUT');
    expect((await home.admin.signIn(key)).body.error).toBe('PASSKEY_UNKNOWN');
    expect(await admin(await home.phone('ben'))).toBe('open');
  });

  it('is checked at each request and each sign-in, however the role was changed', async () => {
    home.db.exec("UPDATE users SET role='learner' WHERE id='ben'");
    expect(await admin(theirs)).toBe('FORBIDDEN');
    expect(await admin(theirs, 'admin/passkeys/options', 'POST')).toBe('FORBIDDEN');
    expect((await home.admin.signIn(key)).body.error).toBe('FORBIDDEN');
  });

  it('while a key is being made, leaves none behind', async () => {
    const cookie = await home.phone('ben');
    const { body: options } = await home.api('admin/passkeys/options', { cookie });
    const late = await passkey({ origin: ORIGIN });
    const answer = await late.create(options);
    // The role goes after the session was checked, just before the key is written
    const { prepare } = home.env.DB;
    home.env.DB.prepare = function (sql) {
      if (sql.startsWith('INSERT INTO passkeys')) home.db.exec("UPDATE users SET role='learner' WHERE id='ben'");
      return prepare.call(this, sql);
    };
    expect((await home.api('admin/passkeys', { cookie, body: { answer } })).status).toBe(409);
    expect(home.db.prepare('SELECT count(*) AS n FROM passkeys WHERE id=?').get(late.id).n).toBe(0);
  });

  it('a blocked administrator is refused with the key, and gets it back when unblocked', async () => {
    const status = (value) => home.api('admin/users/ben', { cookie: google, method: 'PATCH', body: { status: value } });
    await status('blocked');
    expect(await admin(theirs)).toBe('SIGNED_OUT');
    expect((await home.admin.signIn(key)).body.error).toBe('PASSKEY_BLOCKED');
    await status('active');
    expect(await admin((await home.admin.signIn(key)).cookie)).toBe('open');
  });
});
