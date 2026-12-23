// The settings an administrator changes (sign-up, its limits, High load mode, fault details): each value is checked
// before any is written, on the real schema.
import { beforeEach, expect, it } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { changeSettings } from '../../worker/src/admin/settings.ts';

let db;
beforeEach(() => (db = migratedDatabase()));

const change = (body) =>
  changeSettings(
    new Request('https://fluent.example.com/api/v1/admin/settings', { method: 'PATCH', body: JSON.stringify(body) }),
    { DB: d1(db) },
    { id: 'owner', email: 'owner@example.com', role: 'admin' }
  );
const kept = () =>
  Object.fromEntries(
    db
      .prepare('SELECT key, value FROM app_settings')
      .all()
      .map(({ key, value }) => [key, value])
  );
const audited = () => db.prepare('SELECT action, detail FROM audit_events').all();

it('keeps every setting the request names, and says who changed what', async () => {
  const rules = { initial: 1, days: 2, window: 30, award: 1, cap: 5 };
  const asked = {
    highLoad: 'automatic',
    invitationRules: rules,
    signUp: 'invitations',
    dailyCap: 0,
    signUpPace: 100_000,
    diagnostics: 'off'
  };
  expect((await change(asked)).status).toBe(200);
  expect(kept()).toMatchObject({
    highLoad: 'automatic',
    invitationRules: JSON.stringify(rules),
    signUp: 'invitations',
    signUpDailyCap: '0',
    signUpPace: '100000',
    diagnostics: 'off'
  });
  const [event, ...more] = audited();
  expect(more).toEqual([]);
  expect(event.action).toBe('settings.update');
  expect(JSON.parse(event.detail)).toEqual(asked);
});

it('changes nothing when one value may not be what it asks, or when it names no setting', async () => {
  const before = kept();
  for (const wrong of [
    { signUp: 'closed' },
    { signUp: ['open'] },
    { dailyCap: -1 },
    { dailyCap: 100_001 },
    { dailyCap: '5' },
    { signUpPace: 1.5 },
    { signUpPace: null },
    { highLoad: true },
    { diagnostics: 'maybe' },
    { invitationRules: { initial: 1 } }
  ])
    await expect(change({ signUp: 'paused', dailyCap: 7, ...wrong }), JSON.stringify(wrong)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_SETTING'
    });
  for (const empty of [{}, { other: 1 }, { toString: 'open' }])
    await expect(change(empty)).rejects.toMatchObject({ status: 400, message: 'Nothing to change.' });
  expect(kept()).toEqual(before);
  expect(audited()).toEqual([]);
});
