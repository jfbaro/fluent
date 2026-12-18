import { describe, expect, it, vi } from 'vitest';

vi.mock('./sw-client.svelte.ts', () => ({ sw: {} }));
vi.mock('./settings.svelte.ts', () => ({ settings: { prefs: {} } }));
const { bytesShort, roomNeeded } = await import('./library-download.ts');

const storage = (quota: number | undefined, usage: number | undefined) =>
  ({ estimate: async () => ({ quota, usage }) }) as unknown as StorageManager;

describe('room for the library (decision 0250, spec 10.1)', () => {
  it('keeps 20 MB or a tenth free beyond the recordings, whichever is more', () => {
    expect(roomNeeded(100_000_000)).toBe(120_000_000);
    expect(roomNeeded(300_000_000)).toBe(330_000_000);
  });

  it('says how much is missing when the phone is short, and nothing when it has room', async () => {
    expect(await bytesShort(300_000_000, storage(1_000_000_000, 800_000_000))).toBe(130_000_000);
    expect(await bytesShort(300_000_000, storage(1_000_000_000, 100_000_000))).toBe(0);
  });

  it('starts anyway where the browser cannot tell, because only a write proves the room', async () => {
    expect(await bytesShort(300_000_000, undefined)).toBe(0);
    expect(await bytesShort(300_000_000, storage(undefined, undefined))).toBe(0);
    const failing = { estimate: async () => Promise.reject(new Error('no')) } as unknown as StorageManager;
    expect(await bytesShort(300_000_000, failing)).toBe(0);
  });
});
