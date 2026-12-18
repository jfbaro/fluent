// Publishing asks R2 which objects it already has, one R2 call per object. Workers Free allows 1,000 calls to
// Cloudflare services and 10 ms of CPU in one request, so a check holds at most LIMITS.maxObjectsPerCheck objects
// (R25, R87), and the publish tool sends them in batches of that size (tools/release/batches.mjs).
//
// Link previews need absolute addresses (decision 0047). The release does not know where it is served, so its tags
// carry __FLUENT_ORIGIN__ (tools/release/link-preview.mjs) and the learner page fills in the address it was asked on.
// tests/browser/link-preview.spec.ts checks the same against a real release.
import { describe, expect, it } from 'vitest';
import { LIMITS } from '@fluent/shared/release';
import type { Env } from './env.ts';
import { listMissing, readObject, serveLearnerHtml } from './publication.ts';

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

const TEMPLATE = [
  '<html><head><meta name="fluent-publication" content="__FLUENT_PUBLICATION__">',
  '<meta name="fluent-moved" content="__FLUENT_MOVED__" />',
  '<meta property="og:url" content="__FLUENT_ORIGIN__/" />',
  '<meta property="og:image" content="__FLUENT_ORIGIN__/assets/link-preview.0123456789abcdef.png" />',
  '</head></html>'
].join('\n');

const pageEnv = {
  DB: {
    prepare: () => ({
      first: async () => ({ generation: 7, html_key: 'html/learner.a.html', html_sha256: 'f'.repeat(64) })
    })
  },
  OBJECTS: { get: async () => ({ text: async () => TEMPLATE }) }
} as unknown as Env;

const served = async (url: string) => (await serveLearnerHtml(new Request(url), pageEnv)).text();

describe('the learner page for link previews', () => {
  it('offers only the matching domain on an old address, keeping the release usable (0225)', async () => {
    for (const [old, target, other] of [
      ['https://fluent.jfbaro.workers.dev', 'https://fluent.barolab.dev', 'https://staging.fluent.barolab.dev'],
      ['https://fluent-staging.jfbaro.workers.dev', 'https://staging.fluent.barolab.dev', 'https://fluent.barolab.dev']
    ] as const) {
      const env = { ...pageEnv, PUBLIC_ORIGIN: target };
      const main = await serveLearnerHtml(new Request(target), env);
      const legacy = await serveLearnerHtml(
        new Request(old + '/?secret=test', { headers: { 'If-None-Match': main.headers.get('ETag')! } }),
        env
      );
      expect(legacy.status).toBe(200);
      expect(legacy.headers.get('Location')).toBeNull();
      expect(legacy.headers.get('X-Fluent-Publication')).toBe('7');
      expect(await legacy.text()).toContain(`name="fluent-moved" content="${target}"`);
      for (const normal of [
        main,
        await serveLearnerHtml(new Request(old), { ...env, PUBLIC_ORIGIN: other }),
        await serveLearnerHtml(new Request(old), pageEnv)
      ])
        expect(await normal.text()).toContain('name="fluent-moved" content=""');
    }
  });

  it('names the page and its preview image on the origin it was asked on', async () => {
    const html = await served('https://fluent.example/library');
    expect(html).toContain('<meta property="og:url" content="https://fluent.example/" />');
    expect(html).toContain(
      '<meta property="og:image" content="https://fluent.example/assets/link-preview.0123456789abcdef.png" />'
    );
    expect(html).not.toContain('__FLUENT_ORIGIN__');
  });

  it("names the site's own address on any address it is asked on, so an app installed from the old one shares the new (0123)", async () => {
    const env = { ...pageEnv, PUBLIC_ORIGIN: 'https://fluent.barolab.dev' } as unknown as Env;
    for (const asked of ['https://fluent.jfbaro.workers.dev/', 'https://fluent.barolab.dev/library']) {
      const html = await (await serveLearnerHtml(new Request(asked), env)).text();
      expect(html).toContain('<meta property="og:url" content="https://fluent.barolab.dev/" />');
      expect(html).toContain('content="https://fluent.barolab.dev/assets/link-preview.0123456789abcdef.png"');
    }
  });

  it('is not "not modified" for a copy cached before the site had an address of its own (0123)', async () => {
    const before = await serveLearnerHtml(new Request('https://fluent.example/'), pageEnv);
    const env = { ...pageEnv, PUBLIC_ORIGIN: 'https://fluent.barolab.dev' } as unknown as Env;
    const after = await serveLearnerHtml(
      new Request('https://fluent.example/', { headers: { 'If-None-Match': before.headers.get('ETag')! } }),
      env
    );
    expect(after.status).toBe(200);
    const again = await serveLearnerHtml(
      new Request('https://fluent.example/', { headers: { 'If-None-Match': after.headers.get('ETag')! } }),
      env
    );
    expect(again.status).toBe(304);
  });

  it('ignores a setting that is not a plain https address, and uses the one it was asked on (0123)', async () => {
    for (const bad of ['http://fluent.barolab.dev', 'https://fluent.barolab.dev/path', 'fluent.barolab.dev', '"><x>']) {
      const env = { ...pageEnv, PUBLIC_ORIGIN: bad } as unknown as Env;
      const html = await (await serveLearnerHtml(new Request('https://fluent.example/'), env)).text();
      expect(html, bad).toContain('<meta property="og:url" content="https://fluent.example/" />');
    }
  });

  it('cannot be made to break out of an attribute by the host it was asked on', async () => {
    const html = await served('https://a"b.example/');
    expect(html).toContain('content="https://a&#34;b.example/"');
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
