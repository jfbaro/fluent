import { expect, it } from 'vitest';
import config from '../../tests/browser/playwright.config.ts';
import worker from '../../worker/src/index.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

it('browser journeys wait for the first learner release even when sign-in is already available (R233)', async () => {
  const db = migratedDatabase();
  try {
    const env = { DB: d1(db), OTP_DELIVERY: 'dev-log' };
    const probe = new URL(config.webServer.url);
    const get = (path) => worker.fetch(new Request(new URL(path, probe)), env);
    expect((await get('/api/v1/auth/options')).status).toBe(200);
    expect((await get(probe)).status).toBe(503);
    expect(probe.pathname).toBe('/');
  } finally {
    db.close();
  }
});
