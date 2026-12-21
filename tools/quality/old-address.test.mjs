// The old workers.dev address goes off only after its quiet days (decision 0500). These run the Worker's own code
// against the real schema: what counts as a browser on the old address, the one write a day, the first day of the
// watch, and what Admin › Releases is told.
import { beforeEach, describe, expect, it } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import {
  forgetOldAddressNotes,
  noteOldAddressUse,
  oldAddressView,
  watchOldAddress
} from '../../worker/src/release/old-address.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-21T12:00:00Z');
const OLD = 'https://fluent.jfbaro.workers.dev';
const NEW = 'https://fluent.barolab.dev';

function site(publicOrigin = NEW, extra = {}) {
  const db = migratedDatabase();
  const env = { DB: d1(db), PUBLIC_ORIGIN: publicOrigin, ...extra };
  const row = () => db.prepare("SELECT value, updated_by FROM app_settings WHERE key = 'oldAddressLastUse'").get();
  return { db, env, row };
}

/** Asks as a browser would (`headers`), and waits for what the Worker does after its answer */
async function ask(env, address, headers = { 'Sec-Fetch-Site': 'none' }, now = NOW) {
  const later = [];
  const url = new URL(address);
  noteOldAddressUse(new Request(url, { headers }), env, url, { waitUntil: (work) => later.push(work) }, now);
  await Promise.all(later);
  return later.length;
}

beforeEach(() => forgetOldAddressNotes());

describe('a browser on the old address', () => {
  it('is noted once a day, by the service worker check or by fetch metadata', async () => {
    const { env, row } = site();
    expect(await ask(env, `${OLD}/sw.js`, {})).toBe(1);
    expect(row()).toEqual({ value: '2026-12-21', updated_by: 'worker' });
    expect(await ask(env, `${OLD}/`), 'the same day, the same isolate writes nothing').toBe(0);
    expect(await ask(env, `${OLD}/api/v1/me`, { 'Sec-Fetch-Site': 'same-origin' }, NOW + DAY)).toBe(1);
    expect(row().value).toBe('2026-12-22');
  });

  it('never moves the day back', async () => {
    const { env, row } = site();
    await ask(env, `${OLD}/sw.js`, {}, NOW + 2 * DAY);
    forgetOldAddressNotes();
    await ask(env, `${OLD}/sw.js`, {}, NOW);
    expect(row().value).toBe('2026-12-23');
  });

  it('is the only thing noted: not scanners, link previews, the owner in the admin or the new address', async () => {
    const { env, row } = site();
    expect(await ask(env, `${OLD}/`, { 'User-Agent': 'WhatsApp/2.23' })).toBe(0);
    expect(await ask(env, `${OLD}/wp-login.php`, {})).toBe(0);
    expect(await ask(env, `${OLD}/admin/`)).toBe(0);
    expect(await ask(env, `${OLD}/api/v1/admin/publications`)).toBe(0);
    expect(await ask(env, `${NEW}/sw.js`)).toBe(0);
    expect(await ask(env, 'https://fluent-staging.jfbaro.workers.dev/sw.js', {}), 'the other site').toBe(0);
    expect(row()).toBeUndefined();
    for (const publicOrigin of ['', 'https://fluent.example.dev']) {
      const other = site(publicOrigin);
      expect(await ask(other.env, `${OLD}/sw.js`, {}), publicOrigin || 'no address of its own').toBe(0);
    }
  });

  it('is tried again by the next request when the write fails', async () => {
    const { env, row } = site();
    const broken = {
      ...env,
      DB: { prepare: () => ({ bind: () => ({ run: async () => Promise.reject(new Error('D1')) }) }) }
    };
    expect(await ask(broken, `${OLD}/sw.js`, {}), 'the answer never waits for it, nor fails with it').toBe(1);
    expect(row()).toBeUndefined();
    expect(await ask(env, `${OLD}/sw.js`, {})).toBe(1);
    expect(row().value).toBe('2026-12-21');
  });
});

describe('the watch', () => {
  it('starts on the first scheduled run, and never moves a day already noted', async () => {
    const { env, row } = site();
    await watchOldAddress(env, NOW);
    expect(row()).toEqual({ value: '2026-12-21', updated_by: 'watch' });
    forgetOldAddressNotes();
    await watchOldAddress(env, NOW + 5 * DAY);
    expect(row().value, 'the first day stays').toBe('2026-12-21');
    await ask(env, `${OLD}/sw.js`, {}, NOW + 3 * DAY);
    forgetOldAddressNotes();
    await watchOldAddress(env, NOW + 5 * DAY);
    expect(row()).toEqual({ value: '2026-12-24', updated_by: 'worker' });
  });

  it('writes nothing on a site without an old address', async () => {
    const { env, row } = site('https://fluent.example.dev');
    await watchOldAddress(env, NOW);
    expect(row()).toBeUndefined();
  });
});

describe('Admin › Releases', () => {
  it('shows the old address, its quiet days and the command to run', async () => {
    const { env } = site();
    expect(await oldAddressView(env)).toEqual({
      address: OLD,
      off: false,
      lastUse: null,
      quietDays: 30,
      command: 'npm run setup:cloudflare -- --old-address off'
    });
    forgetOldAddressNotes();
    const staging = site('https://staging.fluent.barolab.dev', { OLD_ADDRESS: 'off' });
    await watchOldAddress(staging.env, NOW);
    expect(await oldAddressView(staging.env)).toEqual({
      address: 'https://fluent-staging.jfbaro.workers.dev',
      off: true,
      lastUse: '2026-12-21',
      quietDays: 7,
      command: 'npm run setup:cloudflare -- --staging --old-address on'
    });
  });

  it('shows nothing on a site that never had another address', async () => {
    expect(await oldAddressView(site('').env)).toBeNull();
  });
});
