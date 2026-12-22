// Publishing asks the site which objects it lacks, in batches (tools/release/batches.mjs). On Workers Free one
// request may use 10 ms of CPU: on 14 December 2026 a check of 500 objects went over it, and Cloudflare answered
// HTTP 503 with its error 1102 ("Worker exceeded resource limits") until the staging deploy gave up (R87). With five
// times as many checks, the next deploy then lost one to a dropped connection, which was not tried again (R88).
import { describe, expect, it } from 'vitest';
import { CHECK_BATCH } from './batches.mjs';
import { publisher } from './publisher.mjs';

const BASE = 'https://fluent-staging.example';
const log = () => {};
const TOKEN = 't'.repeat(40);

const objects = (count) =>
  Array.from({ length: count }, (_, i) => ({
    key: `audio/${i.toString(16).padStart(64, '0')}.mp3`,
    sha256: 'a'.repeat(64)
  }));

/** A site that holds the even-numbered objects and refuses, as too much work, any check of more than `most` */
function site(most) {
  const checks = [];
  const fetch = async (url, init) => {
    expect(url).toBe(`${BASE}/api/v1/publish/missing`);
    const asked = JSON.parse(init.body).objects;
    checks.push(asked.length);
    if (asked.length > most) return new Response('error code: 1102', { status: 503 });
    const missing = asked.filter((o) => parseInt(o.key.slice(6, 70), 16) % 2).map((o) => o.key);
    return Response.json({ missing, conflicts: [] });
  };
  return { checks, api: publisher(BASE, TOKEN, { fetch, wait: async () => {}, log }) };
}

describe('asking a site which objects it lacks', () => {
  it('asks again in halves when the site refuses a check as too much work for one request, and finds every missing object (R87)', async () => {
    const { api, checks } = site(40);
    const all = objects(250);
    const missing = await api.missing(all);
    expect([...missing].sort()).toEqual(all.filter((_, i) => i % 2).map((o) => o.key));
    expect(Math.max(...checks)).toBeLessThanOrEqual(CHECK_BATCH);
  });

  it('says on the console when a check is split and when a call is tried again', async () => {
    const lines = [];
    const checks = [];
    const fetch = async (url, init) => {
      const asked = JSON.parse(init.body).objects;
      checks.push(asked.length);
      if (asked.length > 50) return new Response('error code: 1102', { status: 503 });
      return Response.json({ missing: [], conflicts: [] });
    };
    await publisher(BASE, TOKEN, { fetch, wait: async () => {}, log: (line) => lines.push(line) }).missing(
      objects(CHECK_BATCH)
    );
    expect(lines).toContain('  the site refused a check of 100 objects; asking about 50 at a time');
    expect(lines.filter((l) => l.endsWith('HTTP 503; trying again'))).toHaveLength(4);
  });

  it('stops with the site’s answer when it refuses even a small check, without splitting it further', async () => {
    const { api, checks } = site(0);
    await expect(api.missing(objects(CHECK_BATCH))).rejects.toMatchObject({ status: 503 });
    // Five tries each of the batch, its half and its quarter
    expect(checks).toEqual([...Array(5).fill(100), ...Array(5).fill(50), ...Array(5).fill(25)]);
  });

  it('never needs a split while the site keeps up with a whole batch', async () => {
    const { api, checks } = site(CHECK_BATCH);
    await api.missing(objects(CHECK_BATCH * 2 + 1));
    expect(checks).toEqual([CHECK_BATCH, CHECK_BATCH, 1]);
  });

  it('tries a call again when the connection drops, so one reset in a long publish never ends it (R88)', async () => {
    let calls = 0;
    const fetch = async (url, init) => {
      if (++calls === 1) throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
      return Response.json({ missing: JSON.parse(init.body).objects.map((o) => o.key), conflicts: [] });
    };
    const api = publisher(BASE, TOKEN, { fetch, wait: async () => {}, log });
    expect(await api.missing(objects(3))).toEqual(new Set(objects(3).map((o) => o.key)));
    expect(calls).toBe(2);
  });

  it('stops with the reason when the connection keeps dropping, after five tries', async () => {
    let calls = 0;
    const fetch = async () => {
      calls++;
      throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
    };
    const api = publisher(BASE, TOKEN, { fetch, wait: async () => {}, log });
    await expect(api.missing(objects(3))).rejects.toThrow(/missing: fetch failed \(ECONNRESET\)/);
    expect(calls).toBe(5);
  });

  it('tries a call again when its answer stops halfway', async () => {
    let calls = 0;
    const lines = [];
    const fetch = async () => {
      if (++calls > 1) return Response.json({ missing: [], conflicts: [] });
      const cut = new ReadableStream({
        start(body) {
          body.enqueue(new TextEncoder().encode('{"missing":'));
          body.error(new TypeError('terminated'));
        }
      });
      return new Response(cut);
    };
    const api = publisher(BASE, TOKEN, { fetch, wait: async () => {}, log: (line) => lines.push(line) });
    expect(await api.missing(objects(3))).toEqual(new Set());
    expect(lines).toEqual(['  POST /api/v1/publish/missing: terminated; trying again']);
  });

  it('gives up on a call that never answers, says which one, and tries it again', async () => {
    let calls = 0;
    const lines = [];
    const fetch = (url, { signal }) =>
      ++calls > 1
        ? Promise.resolve(Response.json({ missing: [], conflicts: [] }))
        : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const options = { fetch, wait: async () => {}, log: (line) => lines.push(line), answerMs: 20 };
    expect(await publisher(BASE, TOKEN, options).missing(objects(3))).toEqual(new Set());
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/POST \/api\/v1\/publish\/missing: .*timeout; trying again/);
  });
});
