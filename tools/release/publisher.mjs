/**
 * The publisher API of one Fluent site (worker/src/release/publication.ts and worker/src/release/promotion.ts), called with the site's
 * publish token. `publish.mjs` stores a release built on this computer through it, `copy-release.mjs` copies the
 * release staging serves to production, and `deploy` reads and writes staging's records (decision 0081): the commit
 * that last passed its check, the release production last got, and the digest of the site files.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { CHECK_BATCH, inBatches } from './batches.mjs';
import { waitUntilServing } from './serving.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
/** The fewest objects a refused check is split into: a site that refuses this few is failing, not busy (R87) */
const SMALLEST_CHECK = 25;
/** How long a call that asks or commits waits for its whole answer; an upload has no limit, for a slow line */
const ANSWER_MS = 60_000;

/**
 * @param {string} base the site's address
 * @param {string} token its publish token
 */
export function publisher(
  base,
  token,
  { fetch: get = fetch, wait = sleep, log = console.log, answerMs = ANSWER_MS } = {}
) {
  const site = base.replace(/\/$/, '');
  if (token.length < 32) throw new Error(`Missing the publish token of ${site}.`);
  const auth = { Authorization: `Bearer ${token}` };

  /**
   * One call, tried again a few times while the site is busy or failing, or the connection drops (R88), even halfway
   * through the answer, which `read` takes in. Every call is safe to repeat: checks and reads change nothing, objects
   * are content-addressed, and a commit of the release the site already serves answers "unchanged". With `limitMs`, a
   * try that has no whole answer by then counts as dropped.
   */
  async function send(path, init = {}, read = (res) => res, limitMs = 0) {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await get(`${site}${path}`, {
          ...init,
          headers: { ...auth, ...(init.headers ?? {}) },
          ...(limitMs ? { signal: AbortSignal.timeout(limitMs) } : {})
        });
        if (res.ok) return await read(res);
      } catch (error) {
        if (attempt < 4) {
          log(`  ${init.method ?? 'GET'} ${path}: ${error.message}; trying again`);
          await wait(1000 * 2 ** attempt);
          continue;
        }
        const reason = error.cause?.code ?? error.cause?.message;
        throw new Error(`${init.method ?? 'GET'} ${site}${path}: ${error.message}${reason ? ` (${reason})` : ''}`, {
          cause: error
        });
      }
      const text = await res.text();
      if (attempt < 4 && (res.status === 429 || res.status >= 500)) {
        log(`  ${init.method ?? 'GET'} ${path}: HTTP ${res.status}; trying again`);
        await wait(1000 * 2 ** attempt);
        continue;
      }
      throw Object.assign(new Error(`${init.method ?? 'GET'} ${site}${path}: HTTP ${res.status} ${text}`), {
        status: res.status
      });
    }
  }
  const json = (path, init) => send(path, init, (res) => res.json(), answerMs);
  const post = (path, body) =>
    json(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  return {
    base: site,
    async reportCheck(passed) {
      const response = await get(site + '/api/v1/publish/check', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ passed })
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error('Check reporting unavailable');
    },

    /** The live generation and the release it serves: { generation, releaseId, htmlKey, manifestKey, note } */
    status: () => json('/api/v1/publish/status'),

    /**
     * The keys of these objects ({ key, sha256 }) the site does not hold yet; stops if one holds other bytes. A
     * check the site still refuses as too much work for one request (HTTP 503, Cloudflare error 1102) is asked
     * again in halves, down to SMALLEST_CHECK objects (R87).
     */
    async missing(objects) {
      const missing = new Set();
      const check = async (chunk) => {
        let res;
        try {
          res = await post('/api/v1/publish/missing', {
            objects: chunk.map(({ key, sha256: digest }) => ({ key, sha256: digest }))
          });
        } catch (error) {
          if (error.status !== 503 || chunk.length <= SMALLEST_CHECK) throw error;
          const half = Math.ceil(chunk.length / 2);
          log(`  the site refused a check of ${chunk.length} objects; asking about ${half} at a time`);
          await check(chunk.slice(0, half));
          await check(chunk.slice(half));
          return;
        }
        if (res.conflicts.length)
          throw new Error(`Refusing to publish: different bytes already stored under ${res.conflicts.join(', ')}`);
        for (const key of res.missing) missing.add(key);
      };
      for (const chunk of inBatches(objects, CHECK_BATCH)) await check(chunk);
      return missing;
    },

    /**
     * Stores objects ({ key, sha256 }), six at a time, with the bytes `bytesOf(object)` gives. Bytes that do not
     * match their digest are never sent.
     */
    async upload(objects, bytesOf, log = () => {}) {
      let done = 0;
      const queue = [...objects];
      await Promise.all(
        Array.from({ length: 6 }, async () => {
          for (let o = queue.shift(); o; o = queue.shift()) {
            const body = await bytesOf(o);
            if (sha256(body) !== o.sha256) throw new Error(`bytes changed on the way: ${o.key}`);
            await send(`/api/v1/publish/objects/${o.key}`, {
              method: 'PUT',
              headers: { 'X-Content-SHA256': o.sha256, 'Content-Type': 'application/octet-stream' },
              body
            });
            done++;
            if (done % 50 === 0 || done === objects.length) log(`  uploaded ${done}/${objects.length}`);
          }
        })
      );
    },

    /** One stored object's bytes, checked against the digest the site stored them with */
    async object(key) {
      const { bytes, digest } = await send(`/api/v1/publish/objects/${key}`, {}, async (res) => ({
        bytes: Buffer.from(await res.arrayBuffer()),
        digest: res.headers.get('X-Content-SHA256')
      }));
      if (sha256(bytes) !== digest) throw new Error(`${site}/${key} did not arrive whole`);
      return { bytes, sha256: digest };
    },

    /** Makes a release the next generation: { htmlKey, manifestKey, expectedGeneration, note } */
    commit: (release) => post('/api/v1/publish/commit', release),

    /** Waits until the site's entry point serves that generation and manifest (serving.mjs) */
    serves: (generation, manifestKey) => waitUntilServing(site, generation, manifestKey, { fetch: get }),

    /** The latest record of a kind (staging-pass, production-release, site-files), or null */
    async record(kind) {
      return (await json(`/api/v1/publish/records/${kind}`)).record;
    },

    /** Records a new value of a kind; null clears it */
    keep: (kind, value) => post(`/api/v1/publish/records/${kind}`, { value })
  };
}

/** The publisher of a site set up on this computer, from its deployment record and token in .fluent/ */
export function sitePublisher(root, site) {
  const file = site.deploymentFile(root);
  const { url } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (!url) throw new Error(`${site.name} is not set up on this computer (npm run setup:cloudflare).`);
  const tokenFile = site.tokenFile(root);
  return publisher(url, existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
}
