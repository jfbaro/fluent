// Publishing asks R2 which objects it already has, one R2 call per object. Workers Free allows 1,000 calls to
// Cloudflare services and 10 ms of CPU in one request, so a check holds at most LIMITS.maxObjectsPerCheck objects
// (R25, R87), and the publish tool sends them in batches of that size (tools/release/batches.mjs).

import { describe, expect, it, vi } from 'vitest';
import { LIMITS } from '@fluent/shared/release';
import type { Env } from '../env.ts';
import { listMissing, readObject } from './publication.ts';

const TOKEN = 't'.repeat(40);

function bucket() {
  const heads: string[] = [];
  const env = {
    OBJECTS: { head: async (key: string) => (heads.push(key), null) },
    PUBLISH_TOKEN: TOKEN,
    SESSION_PEPPER: 'p'.repeat(40)
  } as unknown as Env;
  return { env, heads };
}

function check(env: Env, count: number): Promise<Response> {
  const objects = Array.from({ length: count }, (_, i) => ({
    key: `audio/${i.toString(16).padStart(64, '0')}.mp3`,
    sha256: 'a'.repeat(64)
  }));
  return listMissing(
    new Request('https://fluent.example/api/v1/publish/missing', {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ objects })
    }),
    env
  );
}

describe('checking which objects R2 has', () => {
  it('refuses a check with more objects than one Worker request may ask R2 about, before asking (R25)', async () => {
    const { env, heads } = bucket();
    await expect(check(env, LIMITS.maxObjectsPerCheck + 1)).rejects.toMatchObject({
      status: 400,
      code: 'TOO_MANY_OBJECTS'
    });
    expect(heads).toEqual([]);
  });

  it('answers a full batch with one R2 call per object, within the free plan', async () => {
    const { env, heads } = bucket();
    const res = await check(env, LIMITS.maxObjectsPerCheck);
    const body = (await res.json()) as { missing: string[] };
    expect(body.missing).toHaveLength(LIMITS.maxObjectsPerCheck);
    expect(heads).toHaveLength(LIMITS.maxObjectsPerCheck);
    expect(LIMITS.maxObjectsPerCheck).toBeLessThanOrEqual(1000);
  });
});

describe('asking only whether a library pack exists (decision 0351)', () => {
  it('a null digest finds a stored pack present, never in conflict, and a missing one missing', async () => {
    const env = {
      OBJECTS: {
        head: async (key: string) => (key.endsWith('a.bin') ? { customMetadata: { sha256: 'b'.repeat(64) } } : null)
      },
      PUBLISH_TOKEN: TOKEN,
      SESSION_PEPPER: 'p'.repeat(40)
    } as unknown as Env;
    const res = await listMissing(
      new Request('https://fluent.example/api/v1/publish/missing', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify({
          objects: [
            { key: 'audio/pack-a.bin', sha256: null },
            { key: 'audio/pack-c.bin', sha256: null }
          ]
        })
      }),
      env
    );
    expect(await res.json()).toEqual({ missing: ['audio/pack-c.bin'], conflicts: [] });
  });
});

describe('reading a stored object, for the copy of staging to production (decision 0081)', () => {
  const KEY = 'assets/index.0123456789abcdef.js';
  const stored = () => {
    const reads: string[] = [];
    const env = {
      OBJECTS: {
        get: async (key: string) => (
          reads.push(key),
          key === KEY ? { body: new Response('bytes').body, size: 5, customMetadata: { sha256: 'a'.repeat(64) } } : null
        )
      },
      PUBLISH_TOKEN: TOKEN,
      SESSION_PEPPER: 'p'.repeat(40)
    } as unknown as Env;
    return { env, reads };
  };
  const ask = (env: Env, key: string, token = TOKEN) =>
    readObject(
      new Request(`https://fluent.example/api/v1/publish/objects/${key}`, {
        headers: { Authorization: `Bearer ${token}` }
      }),
      env,
      key
    );

  it('gives the publisher the bytes and the digest they were stored with, in one R2 read', async () => {
    const { env, reads } = stored();
    const res = await ask(env, KEY);
    expect(await res.text()).toBe('bytes');
    expect(res.headers.get('X-Content-SHA256')).toBe('a'.repeat(64));
    expect(reads).toEqual([KEY]);
  });

  it('gives nothing to anyone without the publish token, nor outside the object folders', async () => {
    const { env, reads } = stored();
    await expect(ask(env, KEY, 'x'.repeat(40))).rejects.toMatchObject({ status: 401 });
    await expect(ask(env, '.dev.vars')).rejects.toMatchObject({ status: 400 });
    await expect(ask(env, 'assets/missing.js')).rejects.toMatchObject({ status: 404 });
    expect(reads).toEqual(['assets/missing.js']);
  });
});

it('asks D1 for the newest release at most once in two seconds, and at once when a publication needs it', async () => {
  vi.resetModules();
  const { currentPublication } = await import('./publication.ts');
  vi.useFakeTimers();
  try {
    let reads = 0;
    const env = {
      DB: { prepare: () => ({ first: async () => ({ generation: ++reads }) }) }
    } as unknown as Env;
    await currentPublication(env);
    vi.advanceTimersByTime(1999);
    expect((await currentPublication(env))?.generation).toBe(1);
    vi.advanceTimersByTime(1);
    expect((await currentPublication(env))?.generation).toBe(2);
    expect((await currentPublication(env, true))?.generation).toBe(3);
  } finally {
    vi.useRealTimers();
  }
});
