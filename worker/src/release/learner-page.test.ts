// The learner page is the one mutable address of a release (decision 0306). Link previews need absolute addresses
// (decision 0047): the release does not know where it is served, so its tags carry __FLUENT_ORIGIN__
// (tools/release/link-preview.mjs) and the page fills in the site's address. tests/browser/link-preview.spec.ts
// checks the same against a real release.
//
// Workers Cache keeps the page at the edge. It cannot run here, so a stand-in below keeps answers by path and query
// (the host and request headers are not in Cloudflare's key either) and drops them by Cache-Tag, as purge() does.
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../env.ts';
import { forgetLearnerPage, learnerPageEntrypoint, serveLearnerPage, type PageContext } from './learner-page.ts';

const TEMPLATE = [
  '<html><head><meta name="fluent-publication" content="__FLUENT_PUBLICATION__">',
  '<meta name="fluent-moved" content="__FLUENT_MOVED__" />',
  '<meta property="og:url" content="__FLUENT_ORIGIN__/" />',
  '<meta property="og:image" content="__FLUENT_ORIGIN__/assets/link-preview.0123456789abcdef.png" />',
  '</head></html>'
].join('\n');

const pageEnv = { OBJECTS: { get: async () => ({ text: async () => TEMPLATE }) } } as unknown as Env;
const pointer = { generation: 7, html_key: 'html/learner.a.html', html_sha256: 'f'.repeat(64) };
const read = async () => pointer;
const serveLearnerHtml = (request: Request, env: Env) => serveLearnerPage(request, env, read);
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

/** Workers Cache in front of the LearnerPage entrypoint: keyed by path and query, purged by tag */
function edgeCache(env: Env, readPointer: () => Promise<typeof pointer | null>) {
  const stored = new Map<string, { body: string; init: ResponseInit; tags: string[] }>();
  const purges: string[][] = [];
  const later: Promise<unknown>[] = [];
  let renders = 0;
  const cache = {
    purge: async ({ tags = [] }: { tags?: string[] }) => {
      purges.push(tags);
      for (const [key, entry] of stored) if (entry.tags.some((tag) => tags.includes(tag))) stored.delete(key);
      return { success: true, errors: [] };
    },
    invalidate: async () => ({ success: true, errors: [] })
  };
  const entry = learnerPageEntrypoint(readPointer);
  const LearnerPage = {
    fetch: async (input: Request) => {
      const ctx = { cache, waitUntil: () => undefined } as unknown as ExecutionContext;
      if (input.method !== 'GET') return entry.fetch(input, env, ctx);
      const url = new URL(input.url);
      const key = url.pathname + url.search;
      const hit = stored.get(key);
      if (hit) return new Response(hit.body, hit.init);
      renders++;
      const response = await entry.fetch(input, env, ctx);
      const policy = response.headers.get('Cache-Control') ?? '';
      if (response.status !== 200 || !policy.startsWith('public')) return response;
      const init = { status: 200, headers: response.headers };
      const body = await response.text();
      stored.set(key, { body, init, tags: (response.headers.get('Cache-Tag') ?? '').split(',') });
      return new Response(body, init);
    }
  } as unknown as Fetcher;
  const ctx: PageContext = {
    exports: { LearnerPage },
    waitUntil: (promise: Promise<unknown>) => void later.push(promise)
  };
  return { ctx, stored, purges, later, renders: () => renders };
}

describe('the learner page at the edge (0306)', () => {
  it('keeps one copy per language and address, whatever host or header asked, and still answers 304', async () => {
    const env = { ...pageEnv, PUBLIC_ORIGIN: 'https://fluent.barolab.dev' } as unknown as Env;
    const edge = edgeCache(env, read);
    const ask = (url: string, headers: Record<string, string> = {}) =>
      serveLearnerPage(new Request(url, { headers }), env, read, edge.ctx);

    const first = await ask('https://fluent.barolab.dev/', { 'Accept-Language': 'pt-BR,pt;q=0.9' });
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('no-cache, max-age=0, must-revalidate');
    expect(first.headers.get('Cache-Tag')).toBeNull();
    expect(first.headers.get('X-Fluent-Publication')).toBe('7');
    await ask('https://fluent.barolab.dev/library?utm=x', { 'Accept-Language': 'pt-BR' });
    await ask('https://fluent.barolab.dev/', { 'Accept-Language': 'pt;q=0.8, en;q=0.1' });
    expect(edge.renders()).toBe(1);

    const etag = first.headers.get('ETag')!;
    const again = await ask('https://fluent.barolab.dev/', {
      'Accept-Language': 'pt-BR',
      'If-None-Match': `W/${etag}`
    });
    expect(again.status).toBe(304);
    expect(edge.renders()).toBe(1);

    // Another language and the moved notice on the old address are other copies, never the one above
    expect(await (await ask('https://fluent.barolab.dev/')).text()).toContain('name="fluent-moved" content=""');
    const old = await ask('https://fluent.jfbaro.workers.dev/', { 'Accept-Language': 'pt-BR' });
    expect(await old.text()).toContain('name="fluent-moved" content="https://fluent.barolab.dev"');
    expect(edge.renders()).toBe(3);
  });

  it('shows a new generation at once after a commit, and purges again for a copy stored during the commit', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let live = pointer;
    const edge = edgeCache(pageEnv, async () => live);
    const ask = async () =>
      (await serveLearnerPage(new Request('https://fluent.example/'), pageEnv, read, edge.ctx)).headers.get(
        'X-Fluent-Publication'
      );
    expect(await ask()).toBe('7');
    live = { ...pointer, generation: 8 };
    expect(await ask()).toBe('7'); // the edge copy, until the commit purges it
    expect(await forgetLearnerPage(edge.ctx)).toBe('purged');
    expect(await ask()).toBe('8');

    // A miss that read generation 8 just before generation 9 was committed stores it after the first purge
    live = { ...pointer, generation: 9 };
    expect(await forgetLearnerPage(edge.ctx)).toBe('purged');
    edge.stored.clear();
    live = { ...pointer, generation: 8 };
    expect(await ask()).toBe('8');
    live = { ...pointer, generation: 9 };
    await vi.advanceTimersByTimeAsync(5_000);
    await Promise.all(edge.later);
    expect(await ask()).toBe('9');
    expect(edge.purges.every((tags) => tags.join() === 'learner-page')).toBe(true);
    vi.useRealTimers();
  });

  it('never lets the edge keep a copy that nothing could purge', async () => {
    const entry = learnerPageEntrypoint(read);
    const ctx = { waitUntil: () => undefined } as unknown as ExecutionContext;
    const page = await entry.fetch(
      new Request('https://x/__fluent/page?lang=en&origin=https://a.example&named=0&moved=0'),
      pageEnv,
      ctx
    );
    expect(page.status).toBe(200);
    expect(page.headers.get('Cache-Control')).toBe('no-store');
    expect(await (await entry.fetch(new Request('https://x/', { method: 'POST' }), pageEnv, ctx)).json()).toEqual({
      result: 'not-cached'
    });
    expect(await forgetLearnerPage({})).toBe('not-cached');
  });

  it('keeps nothing at the edge while no release is published', async () => {
    const edge = edgeCache(pageEnv, async () => null);
    const page = await serveLearnerPage(new Request('https://fluent.example/'), pageEnv, read, edge.ctx);
    expect(page.status).toBe(503);
    expect(page.headers.get('Cache-Control')).toBe('no-store');
    expect(edge.stored.size).toBe(0);
  });
});
