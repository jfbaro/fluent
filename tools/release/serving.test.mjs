import { describe, expect, it } from 'vitest';
import { waitUntilServing } from './serving.mjs';

/** A site whose entry point answers these generations in turn, the last one from then on */
function site(...generations) {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const generation = generations[Math.min(calls.length, generations.length) - 1];
    // The page names its release's manifest; only that name matters here
    return new Response(`manifest-${generation}`, {
      headers: { 'X-Fluent-Publication': String(generation) }
    });
  };
  return { calls, fetch };
}

describe('after a commit, publish waits until the site serves the new release', () => {
  it('waits out instances that still serve the old generation for a moment (R78)', async () => {
    const { calls, fetch } = site(5, 5, 6);
    await expect(waitUntilServing('https://x.example', 6, 'manifest-6', { fetch, waitMs: 0 })).resolves.toBe('6');
    expect(calls).toEqual(['https://x.example/', 'https://x.example/', 'https://x.example/']);
  });

  it('fails when the site never serves it, saying what it served last', async () => {
    const { calls, fetch } = site(5);
    await expect(
      waitUntilServing('https://x.example', 6, 'manifest-6', { fetch, tries: 4, waitMs: 0 })
    ).rejects.toThrow('verification failed after 4 tries: status 200, generation 5');
    expect(calls).toHaveLength(4);
  });

  it('wants the new release’s manifest in the page, not only its generation number', async () => {
    const { fetch } = site(6);
    await expect(
      waitUntilServing('https://x.example', 6, 'manifest-7', { fetch, tries: 2, waitMs: 0 })
    ).rejects.toThrow('generation 6 without its manifest');
  });
});
