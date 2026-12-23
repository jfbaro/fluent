import { beforeEach, afterEach, expect, it } from 'vitest';
import { migratedDatabase, d1 } from './support/d1-sqlite.mjs';
import { validRules, invitationDigits } from '../../packages/shared/src/invitations.ts';
import { accountFor, requestCode } from '../../worker/src/sign-in/auth.ts';
import { inspectInvitation } from '../../worker/src/sign-in/invitation-access.ts';
import { balance, handleInvitations } from '../../worker/src/sign-in/invitations.ts';
import { visit, nextVisit } from '../../worker/src/sign-in/invitation-days.ts';
import { settingsChanged } from '../../worker/src/operations/settings.ts';
import { DAY_MS } from '@fluent/shared/time';
let db, env;
const now = Date.now(),
  owner = { id: 'owner', email: 'owner@example.com' },
  member = { id: 'ana', email: 'ana@example.com' };
const request = (body = {}, network = '', method = 'POST') =>
  new Request('https://fixture.invalid/', {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Fluent-Test-Network': network },
    body: JSON.stringify(body)
  });
function mode(value) {
  db.prepare("UPDATE app_settings SET value=? WHERE key='signUp'").run(value);
}
function rules(value) {
  db.prepare("UPDATE app_settings SET value=? WHERE key='invitationRules'").run(JSON.stringify(value));
  settingsChanged(env);
}
const make = async (seats = 1, admin = false) =>
  (await (await handleInvitations(request({ language: 'en', seats }), env, admin ? owner : member, admin)).json())
    .items[0];
beforeEach(() => {
  db = migratedDatabase(['ana', 'owner']);
  db.exec("UPDATE users SET role='admin' WHERE id='owner'");
  env = { DB: d1(db), OTP_DELIVERY: 'dev-log', OTP_PEPPER: 'test-only'.repeat(6) };
  mode('invitations');
});
afterEach(() => db.close());
it('keeps all 90 bits across the 64-bit boundary, expires gaps and caps awards', () => {
  const r = { initial: 0, days: 3, window: 90, award: 4, cap: 3 };
  expect(validRules(r)).toBe(true);
  for (const change of [{ window: 91 }, { days: 0 }, { days: 91 }, { initial: 4 }, { award: 1.5 }])
    expect(validRules({ ...r, ...change })).toBe(false);
  const visit = (elapsed) => nextVisit({ bits: ((1n << 66n) | 1n).toString(16), day: 1, balance: 2 }, elapsed + 1, r);
  expect(visit(23)).toEqual({ bits: '0', grant: 1 });
  expect(visit(24).grant).toBe(0);
  expect(visit(9000)).toEqual({ bits: '1', grant: 0 });
  expect(visit(0)).toBeNull();
});
it('credits one member once across phones, resets after earning and never claws grants back', async () => {
  rules({ initial: 0, days: 2, window: 3, award: 2, cap: 3 });
  mode('open');
  const user = await accountFor(request(), env, 'new@example.com', now);
  const amount = async () => (await balance(env, user.id, now)).available;
  expect(await amount()).toBe(0);
  await visit(env, user.id, now);
  await Promise.all([visit(env, user.id, now + DAY_MS), visit(env, user.id, now + DAY_MS)]);
  expect(await amount()).toBe(2);
  await visit(env, user.id, now + 2 * DAY_MS);
  expect(await amount()).toBe(2);
  rules({ initial: 1, days: 1, window: 3, award: 1, cap: 1 });
  await visit(env, user.id, now + 3 * DAY_MS);
  expect(await amount()).toBe(2);
  expect(db.prepare("SELECT invitation_day AS day FROM users WHERE id='ana'").get().day).toBeNull();
});
it('only one confirmed new account can take a personal invitation', async () => {
  const item = await make();
  expect(item.code).toMatch(/^\d{12}$/);
  expect(invitationDigits('Fluent 4821-9930 1765')).toBe('482199301765');
  expect((await inspectInvitation(request(), env, item.code, now)).id).toBe(item.id);
  expect((await accountFor(request(), env, member.email, now, item.id)).id).toBe('ana');
  const joined = await Promise.all(['a', 'b'].map((x) => accountFor(request(), env, x + '@example.com', now, item.id)));
  expect(joined.filter((u) => u.id)).toHaveLength(1);
  expect((await balance(env, 'ana', now)).available).toBe(2);
  db.prepare('DELETE FROM users WHERE id=?').run(joined.find((u) => u.id).id);
  expect((await inspectInvitation(request(), env, item.code, now)).status).toBe('used');
  expect((await balance(env, 'ana', now)).available).toBe(2);
});
it('stops at three seats under ten simultaneous joins and never releases a blocked seat', async () => {
  const item = await make(3, true);
  const joined = await Promise.all(
    Array.from({ length: 10 }, (_, i) => accountFor(request(), env, i + '@example.com', now, item.id))
  );
  expect(joined.filter((u) => u.id)).toHaveLength(3);
  db.prepare("UPDATE users SET status='blocked' WHERE id=?").run(joined.find((u) => u.id).id);
  expect((await inspectInvitation(request(), env, item.code, now)).status).toBe('full');
  expect(await accountFor(request(), env, 'z@example.com', now, item.id)).toBe('invitation');
});
it('allows only three seats per network in a rolling hour', async () => {
  const item = await make(6, true);
  for (let i = 0; i < 3; i++)
    expect((await accountFor(request({}, 'lan'), env, i + '@example.com', now, item.id)).id).toBeTruthy();
  expect(await accountFor(request({}, 'lan'), env, 'x@example.com', now, item.id)).toBe('invitation');
  expect((await accountFor(request({}, 'lan'), env, 'x@example.com', now + 3600001, item.id)).id).toBeTruthy();
});
it('preserves accounts and reservations between modes, returns unused codes and hides blocked inviters', async () => {
  const item = await make();
  mode('paused');
  expect(await accountFor(request(), env, 'new@example.com', now, item.id)).toBe('paused');
  expect((await accountFor(request(), env, member.email, now)).id).toBe(member.id);
  mode('open');
  db.exec("UPDATE users SET status='blocked' WHERE id='ana'");
  expect(await accountFor(request(), env, 'no@example.com', now, item.id)).toBe('invitation');
  db.exec("UPDATE users SET status='active' WHERE id='ana'");
  expect((await balance(env, 'ana', now + 31 * DAY_MS)).available).toBe(3);
  await handleInvitations(request({}, '', 'DELETE'), env, member, false, item.id);
  expect((await balance(env, 'ana', now)).available).toBe(3);
  mode('invitations');
  expect(await accountFor(request(), env, 'no@example.com', now, item.id)).toBe('invitation');
});
it('never reveals whether a submitted address exists if the code is invalid', async () => {
  for (const email of [member.email, 'new@example.com'])
    expect(await (await requestCode(request({ email, invitation: 'invalid' }), env)).json()).toEqual({
      accepted: true
    });
  expect(db.prepare('SELECT count(*) AS n FROM otp_challenges').get().n).toBe(0);
});

it('paces concurrent newcomers across both sign-in methods without spending a seat on a wait', async () => {
  mode('open');
  const invitation = await make(3, true);
  db.exec("INSERT INTO app_settings(key,value,updated_at) VALUES('signUpPace','1',0)");
  const first = await accountFor(request(), env, 'first@example.com', now);
  expect(first.id).toBeTruthy();
  expect((await accountFor(request(), env, 'first@example.com', now + 1)).id).toBe(first.id);
  expect(await accountFor(request(), env, 'waiting@example.com', now + 59999, invitation.id)).toBe('paced');
  expect(db.prepare('SELECT seats_taken FROM invitations WHERE id=?').get(invitation.id).seats_taken).toBe(0);
  const batch = await Promise.all(
    ['second', 'third', 'fourth'].map((name) =>
      accountFor(request(), env, name + '@example.com', now + 60000, invitation.id)
    )
  );
  expect(batch.filter((v) => v === 'paced')).toHaveLength(2);
  expect(db.prepare('SELECT seats_taken FROM invitations WHERE id=?').get(invitation.id).seats_taken).toBe(1);
  db.exec("UPDATE app_settings SET value='0' WHERE key='signUpPace'");
  expect((await accountFor(request(), env, 'waiting@example.com', now + 60001, invitation.id)).id).toBeTruthy();
});
