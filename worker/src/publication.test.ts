// Publishing asks R2 which objects it already has, one R2 call per object. Workers Free allows 1,000 calls to
// Cloudflare services in one request, so a check holds at most LIMITS.maxObjectsPerCheck objects, and the publish
// tool sends them in batches of that size (tools/release/batches.mjs).
//
// Link previews need absolute addresses (decision 0047). The release does not know where it is served, so its tags
// carry __FLUENT_ORIGIN__ (tools/release/link-preview.mjs) and the learner page fills in the address it was asked on.
// tests/browser/link-preview.spec.ts checks the same against a real release.
import { describe, expect, it } from 'vitest';
import { LIMITS } from '@fluent/shared/release';
import type { Env } from './env.ts';
import { listMissing, serveLearnerHtml } from './publication.ts';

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
  it('names the page and its preview image on the origin it was asked on', async () => {
    const html = await served('https://fluent.example/library');
    expect(html).toContain('<meta property="og:url" content="https://fluent.example/" />');
    expect(html).toContain(
      '<meta property="og:image" content="https://fluent.example/assets/link-preview.0123456789abcdef.png" />'
    );
    expect(html).not.toContain('__FLUENT_ORIGIN__');
  });

  it('cannot be made to break out of an attribute by the host it was asked on', async () => {
    const html = await served('https://a"b.example/');
    expect(html).toContain('content="https://a&#34;b.example/"');
  });
});
