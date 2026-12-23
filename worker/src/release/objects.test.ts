// Decision 0019: every learner request reads R2 at most twice and never writes to it. With the Workers Free cap on
// requests a day, that keeps R2 reads under the free monthly allowance, so the account cannot be charged. Decision
// 0073: a whole file takes one read.
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../env.ts';

const session = vi.hoisted(() => ({ user: { id: 'u1', role: 'learner', status: 'active' } as object | null }));
vi.mock('../sign-in/auth.ts', () => ({ getUser: async () => session.user }));
const { serveObject } = await import('./objects.ts');
const { currentPublication } = await import('./publication.ts');
const { serveLearnerPage } = await import('./learner-page.ts');
const serveLearnerHtml = (req: Request, env: Env) => serveLearnerPage(req, env, currentPublication);

const BODY = new TextEncoder().encode('x'.repeat(4096));

function r2(exists = true) {
  const calls: string[] = [];
  const object = () => ({
    size: BODY.length,
    etag: 'e',
    customMetadata: { sha256: 'abc' },
    body: new Response(BODY).body,
    text: async () => '<html><meta name="fluent-publication" content="__FLUENT_PUBLICATION__"></html>'
  });
  const bucket = {
    head: async () => (calls.push('head'), exists ? object() : null),
    get: async () => (calls.push('get'), exists ? object() : null),
    put: async () => (calls.push('put'), null),
    delete: async () => (calls.push('delete'), null),
    list: async () => (calls.push('list'), { objects: [] })
  };
  const db = {
    prepare: () => ({
      bind: () => db.prepare(),
      first: async () => ({ generation: 7, html_key: 'releases/a.html', html_sha256: 'f'.repeat(64) })
    })
  };
  return { env: { OBJECTS: bucket, DB: db } as unknown as Env, calls };
}

const request = (path: string, init: RequestInit = {}) => new Request(`https://fluent.example${path}`, init);

describe('R2 operations per request (decisions 0019 and 0073)', () => {
  // A whole file is one R2 call: each call is a trip to the bucket, and a second one would add its time (0073).
  const cases: [string, string, RequestInit, boolean, string[]][] = [
    ['a code file', '/assets/app.js', {}, true, ['get']],
    ['a code file the phone already has', '/assets/app.js', { headers: { 'If-None-Match': '"abc"' } }, true, ['get']],
    ['a HEAD request', '/assets/app.js', { method: 'HEAD' }, true, ['head']],
    ['a missing object', '/assets/missing.js', {}, false, ['get']],
    ['an audio clip', '/audio/clip.mp3', {}, true, ['get']],
    ['part of an audio clip', '/audio/clip.mp3', { headers: { Range: 'bytes=0-1023' } }, true, ['head', 'get']]
  ];
  for (const [what, path, init, exists, expected] of cases) {
    it(`${what}: ${expected.join(' then ')}, no writes`, async () => {
      const { env, calls } = r2(exists);
      await serveObject(request(path, init), env, path);
      expect(calls).toEqual(expected);
    });
  }

  it('the learner page: one read, no writes', async () => {
    const { env, calls } = r2();
    await serveLearnerHtml(request('/'), env);
    expect(calls).toEqual(['get']);
  });

  // Every launch asks whether the page changed, so this is the Worker's most frequent answer (0306).
  it('the learner page a phone already has: 304 with no read at all', async () => {
    const { env, calls } = r2();
    const etag = (await serveLearnerHtml(request('/'), env)).headers.get('ETag')!;
    calls.length = 0;
    expect((await serveLearnerHtml(request('/', { headers: { 'If-None-Match': etag } }), env)).status).toBe(304);
    expect(calls).toEqual([]);
  });
});

// Cloudflare compresses text on its way to the phone and turns a strong ETag into a weak one (W/"..."). The browser
// sends that weak tag back, and RFC 9110 compares If-None-Match weakly, so it must still mean "unchanged".
describe('a phone that already has the file gets 304 behind Cloudflare', () => {
  const weak = (tag: string) => ({ headers: { 'If-None-Match': `W/${tag}` } });

  it('the learner page and a code file answer 304 to the weakened ETag Cloudflare handed out (R71)', async () => {
    const { env } = r2();
    const page = await serveLearnerHtml(request('/'), env);
    const tag = page.headers.get('ETag')!;
    expect((await serveLearnerHtml(request('/', weak(tag)), env)).status).toBe(304);

    const file = await serveObject(request('/assets/app.js'), env, '/assets/app.js');
    expect(
      (await serveObject(request('/assets/app.js', weak(file.headers.get('ETag')!)), env, '/assets/app.js')).status
    ).toBe(304);
  });

  it('a list of tags or a tag for other bytes is compared tag by tag', async () => {
    const { env } = r2();
    const ask = (inm: string) =>
      serveObject(request('/assets/app.js', { headers: { 'If-None-Match': inm } }), env, '/assets/app.js');
    expect((await ask('"old", W/"abc"')).status).toBe(304);
    expect((await ask('*')).status).toBe(304);
    expect((await ask('W/"abd"')).status).toBe(200);
    expect((await ask('"ab"c"')).status).toBe(200);
  });
});

// A phone whose session ended (its cookie ran out, or the account signed out on the server) must still take a new
// release, or an app whose page cannot ask to sign in again stays on it for good. Code, manifests and catalog text are
// all built from the public repository; only the recordings cost money to serve, so only they need a session.
describe('what a phone without a session gets', () => {
  it('release manifests, code and catalog text, but no recordings (R112)', async () => {
    const { env } = r2();
    session.user = null;
    try {
      for (const path of ['/releases/abc.json', '/assets/app.js', '/content/catalog-en.json']) {
        const res = await serveObject(request(path), env, path);
        expect(res.status, path).toBe(200);
        expect(res.headers.get('Cache-Control'), path).toBe('public, max-age=31536000, immutable');
      }
      const clip = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3');
      expect(clip.status).toBe(401);
    } finally {
      session.user = { id: 'u1', role: 'learner', status: 'active' };
    }
  });
});

it('keeps the device pass short and checks it before sharing a whole clip', async () => {
  const { env, calls } = r2();
  env.SESSION_PEPPER = crypto.randomUUID();
  env.OTP_DELIVERY = 'dev-log';
  const { clipCookie, hasClipPass } = await import('./clip-pass.ts');
  const path = '/audio/example.mp3';
  const now = Date.now();
  const token = crypto.randomUUID();
  const pass = (await clipCookie(env, token, now)).split(';')[0];
  const req = request(path, { headers: { cookie: 'fluent_session=' + token + '; ' + pass } });
  expect(await hasClipPass(req, env, token, now + 299999)).toBe(true);
  expect(await hasClipPass(req, env, token, now + 300000)).toBe(false);
  expect(await hasClipPass(req, env, token + 'x', now)).toBe(false);
  expect(await hasClipPass(req, env, null, now)).toBe(false);
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (task: Promise<unknown>) => pending.push(task) };
  let copy: Response | undefined;
  const match = vi.fn(async () => copy?.clone());
  const put = vi.fn(async (key: Request, res: Response) => {
    expect(key.headers.has('Cookie')).toBe(false);
    expect(res.headers.has('Set-Cookie')).toBe(false);
    copy = res;
  });
  vi.stubGlobal('caches', { open: async () => ({ match, put }) });
  const user = session.user;
  session.user = null;
  try {
    const first = await serveObject(req, env, path, ctx);
    expect(first.status).toBe(200);
    await Promise.all(pending);
    expect(put).toHaveBeenCalledOnce();
    const denied = await serveObject(request(path), env, path, ctx);
    expect(denied.status).toBe(401);
    expect(match).toHaveBeenCalledOnce();
    const hit = await serveObject(req, env, path, ctx);
    expect(hit.headers.get('Cache-Control')).toContain('private');
    expect(await hit.text()).toBe(await first.text());
    expect(calls).toEqual(['get']);
    match.mockRejectedValueOnce(new Error('unavailable'));
    expect((await serveObject(req, env, path, ctx)).status).toBe(200);
    expect(calls).toEqual(['get', 'get']);
  } finally {
    session.user = user;
    vi.unstubAllGlobals();
  }
});

it('plays an authorised clip when the runtime has no Cache API (R256)', async () => {
  const { env, calls } = r2();
  const path = '/audio/example.mp3';
  vi.stubGlobal('caches', undefined);
  try {
    const response = await serveObject(request(path), env, path, { waitUntil: () => {} });
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('private');
    expect(calls).toEqual(['get']);
  } finally {
    vi.unstubAllGlobals();
  }
});
