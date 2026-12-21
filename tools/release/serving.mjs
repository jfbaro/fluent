/**
 * Waits after a publication until the site really serves the new release (R78), because Worker instances keep the
 * current publication in memory for a moment.
 */
import { setTimeout as sleep } from 'node:timers/promises';
/**
 * Waits until a site's entry point serves a newly committed release (R78). Each Worker instance keeps the current
 * publication in memory for 2 seconds (worker/src/release/publication.ts), so an instance that answered just before the
 * commit can still serve the old generation for a moment. One fetch right after the commit proves nothing either way.
 *
 * @param {string} base the site's address, without a trailing slash
 * @param {number} generation the generation the commit made current
 * @param {string} manifestKey the new release's manifest, which its page names
 * @returns {Promise<string>} the generation served
 */
export async function waitUntilServing(
  base,
  generation,
  manifestKey,
  { fetch: get = fetch, tries = 15, waitMs = 1000 } = {}
) {
  for (let attempt = 1; ; attempt++) {
    const res = await get(`${base}/`, { headers: { Accept: 'text/html' }, cache: 'no-store' });
    const html = await res.text();
    const served = res.headers.get('X-Fluent-Publication');
    if (res.status === 200 && served === String(generation) && html.includes(manifestKey)) return served;
    const what =
      res.status === 200 && served === String(generation)
        ? `generation ${served} without its manifest`
        : `status ${res.status}, generation ${served}`;
    if (attempt >= tries) throw new Error(`verification failed after ${tries} tries: ${what}`);
    await sleep(waitMs);
  }
}
