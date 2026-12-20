import { expect, it } from 'vitest';
import config from '../../tests/browser/playwright.config.ts';
import base from '../../tests/upgrade/install-base.config.ts';
import worker from '../../worker/src/index.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

async function waitsForHome(settings) {
  const db = migratedDatabase();
  try {
    const env = { DB: d1(db), OTP_DELIVERY: 'dev-log' };
    const probe = new URL(settings.webServer.url);
    const get = (path) => worker.fetch(new Request(new URL(path, probe)), env);
    expect((await get('/api/v1/auth/options')).status).toBe(200);
    expect((await get(probe)).status).toBe(503);
    expect(probe.pathname).toBe('/');
  } finally {
    db.close();
  }
}

it('browser journeys wait for the first learner release even when sign-in is already available (R233)', () =>
  waitsForHome(config));

it('an old phone starts only after its first local release is available (R424)', () => waitsForHome(base));
