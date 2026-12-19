// Decision 0309 requires a real controller even when the static checker finds a worker file.
import { expect, it } from 'vitest';
import { pwaPasses } from './pwa-check.mjs';

const site = 'http://127.0.0.1:8787';
const worker = { controller: site + '/sw.js', active: site + '/sw.js', scope: site + '/' };
const shared = { status: 'warn', code: 'service-worker.registration.conventional-only' };

it('accepts registration in a shared module only when the phone is controlled by the right worker (R313)', () => {
  expect(pwaPasses([shared], site, worker)).toBe(true);
  for (const wrong of [{ controller: null }, { active: site + '/old.js' }, { scope: site + '/admin/' }]) {
    expect(pwaPasses([shared], site, { ...worker, ...wrong })).toBe(false);
  }
  expect(pwaPasses([shared], site, null)).toBe(false);
  expect(pwaPasses([shared], 'https://example.org', worker)).toBe(false);
});

it('still rejects a failed check or a new warning even with a working registration', () => {
  expect(pwaPasses([{ ...shared, status: 'fail' }], site, worker)).toBe(false);
  expect(pwaPasses([shared, { status: 'warn', code: 'new' }], site, worker)).toBe(false);
  expect(pwaPasses([{ status: 'warn', code: 'service-worker.registration.dynamic-unresolved' }], site, null)).toBe(
    false
  );
});
