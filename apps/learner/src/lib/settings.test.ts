import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { UserDb } from './storage/db.ts';

// Outside a screen a rune is only the value it holds
vi.stubGlobal(
  '$state',
  Object.assign(<T>(value: T) => value, { snapshot: structuredClone })
);
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
vi.stubGlobal('document', {
  documentElement: { setAttribute: () => undefined, removeAttribute: () => undefined },
  querySelectorAll: () => []
});
const { settings } = await import('./settings.svelte.ts');

/** What the app uses after it opens with these preferences saved on the phone */
async function opened(saved: Record<string, unknown>) {
  const db = await UserDb.open(`settings-${JSON.stringify(saved)}`);
  await db.setMeta('settings', saved);
  await settings.load(db);
  db.close();
  return settings.prefs;
}

it('keeps a saved 2, 5 or 10 seconds and uses five for a first visit or a retired pause', async () => {
  const pauses: number[] = [];
  for (const listenThink of [2, 5, 10, undefined, 15]) pauses.push((await opened({ listenThink })).listenThink);
  expect(pauses).toEqual([2, 5, 10, 5, 5]);
});

it('puts back the default of any choice saved in a form Settings does not offer, and keeps the rest', async () => {
  const saved = {
    accent: 'au',
    speed: 3,
    listenGuidance: 'full',
    confirmHide: 'no',
    listenShuffle: true,
    newPerDay: 15
  };
  expect(await opened(saved)).toMatchObject({
    accent: 'us',
    speed: 1,
    listenGuidance: 'auto',
    confirmHide: true,
    listenShuffle: true,
    newPerDay: 15
  });
});
