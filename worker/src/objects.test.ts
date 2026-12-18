// Decision 0019: every learner request reads R2 at most twice and never writes to it. With the Workers Free cap on
// requests a day, that keeps R2 reads under the free monthly allowance, so the account cannot be charged. Decision
// 0073: a whole file takes one read.
import { describe, expect, it, vi } from 'vitest';
import type { Env } from './env.ts';

const session = vi.hoisted(() => ({
  user: { id: 'u1', role: 'learner', status: 'active' } as object | null,
  lookups: 0
}));
vi.mock('./auth.ts', () => ({ getUser: async () => (session.lookups++, session.user) }));
const { serveObject } = await import('./objects.ts');
const { serveLearnerHtml } = await import('./publication.ts');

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
  const env = { OBJECTS: bucket, DB: db, SESSION_PEPPER: 'p'.repeat(32), OTP_DELIVERY: 'email' };
  return { env: env as unknown as Env, calls };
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

// Decision 0250: a full library is about ten thousand recordings, and D1 answers from North America. The first
// recording costs a session lookup and brings a pass; the rest go through on the pass, checked where the request
// lands.
describe('the recordings pass', () => {
  const cookieOf = (res: Response) => /__Host-fluent_audio=([^;]*)/.exec(res.headers.get('Set-Cookie') ?? '')?.[1];
  const withPass = (pass: string) => ({ headers: { Cookie: `__Host-fluent_audio=${pass}` } });

  it('the first recording looks the session up once and brings a pass; the next ones need no lookup', async () => {
    const { env } = r2();
    session.lookups = 0;
    const first = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3');
    expect(first.status).toBe(200);
    expect(session.lookups).toBe(1);
    const pass = cookieOf(first)!;
    expect(first.headers.get('Set-Cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict; Max-Age=3600/);
    for (let i = 0; i < 3; i++) {
      const next = await serveObject(request('/audio/clip.mp3', withPass(pass)), env, '/audio/clip.mp3');
      expect(next.status).toBe(200);
      expect(next.headers.get('Set-Cookie')).toBeNull();
      expect(next.headers.get('Server-Timing')).toMatch(/^pass, r2;dur=\d+$/);
    }
    expect(session.lookups).toBe(1);
  });

  it('a pass that ran out, was changed or was signed by another Worker means a session lookup', async () => {
    const { env } = r2();
    const res = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3');
    const [expires, mac] = cookieOf(res)!.split('.') as [string, string];
    const forged = [
      `${Date.now() - 1}.${mac}`,
      `${Number(expires) + 1}.${mac}`,
      `${expires}.${mac.replace(/^./, (c) => (c === 'a' ? 'b' : 'a'))}`,
      `${Date.now() + 365 * 86_400_000}.${mac}`,
      'garbage'
    ];
    const other = { ...env, SESSION_PEPPER: 'q'.repeat(32) } as Env;
    session.user = null;
    try {
      for (const pass of forged) {
        const answer = await serveObject(request('/audio/clip.mp3', withPass(pass)), env, '/audio/clip.mp3');
        expect(answer.status, pass).toBe(401);
      }
      const signedElsewhere = await serveObject(
        request('/audio/clip.mp3', withPass(cookieOf(res)!)),
        other,
        '/audio/clip.mp3'
      );
      expect(signedElsewhere.status).toBe(401);
    } finally {
      session.user = { id: 'u1', role: 'learner', status: 'active' };
    }
  });

  it("a recording is never kept in the browser's HTTP cache, which would hold the library twice (R250)", async () => {
    const { env } = r2();
    const clip = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3');
    expect(clip.headers.get('Cache-Control')).toBe('private, no-store');
    const code = await serveObject(request('/assets/app.js'), env, '/assets/app.js');
    expect(code.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
  });
});

// Decision 0250: the next phone at the same Cloudflare location gets a file from there, without the trip to R2, and
// still only after the Worker's own checks.
describe("Cloudflare's cache at the location", () => {
  function fakeEdge() {
    // Like Cloudflare's, each match is a response of its own
    const kept = new Map<string, { bytes: ArrayBuffer; headers: Headers }>();
    const edge = {
      match: async (key: string) => {
        const copy = kept.get(key);
        return copy && new Response(copy.bytes.slice(0), { headers: copy.headers });
      },
      put: async (key: string, res: Response) =>
        void kept.set(key, { bytes: await res.arrayBuffer(), headers: new Headers(res.headers) })
    };
    return { edge, kept };
  }
  function context() {
    const waits: Promise<unknown>[] = [];
    return { ctx: { waitUntil: (p: Promise<unknown>) => waits.push(p) } as unknown as ExecutionContext, waits };
  }

  it('keeps a whole file after the first read of R2 and serves it from there, never a cookie', async () => {
    const { edge, kept } = fakeEdge();
    vi.stubGlobal('caches', { default: edge });
    try {
      const { env, calls } = r2();
      const { ctx, waits } = context();
      const first = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3', ctx);
      expect((await first.arrayBuffer()).byteLength).toBe(BODY.length);
      await Promise.all(waits);
      const copy = (await edge.match('https://fluent.example/audio/clip.mp3'))!;
      expect(copy.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(copy.headers.get('Set-Cookie')).toBeNull();

      const again = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3', ctx);
      expect(again.status).toBe(200);
      expect((await again.arrayBuffer()).byteLength).toBe(BODY.length);
      expect(again.headers.get('ETag')).toBe('"abc"');
      expect(again.headers.get('Cache-Control')).toBe('private, no-store');
      expect(again.headers.get('Server-Timing')).toMatch(/edge/);
      expect(calls).toEqual(['get']);

      session.user = null;
      const stranger = await serveObject(request('/audio/clip.mp3'), env, '/audio/clip.mp3', ctx);
      expect(stranger.status, 'the copy at the location still needs a session or a pass').toBe(401);
    } finally {
      session.user = { id: 'u1', role: 'learner', status: 'active' };
      vi.unstubAllGlobals();
    }
  });

  it('answers 304 from the copy, and leaves byte ranges, HEAD and missing files to R2', async () => {
    const { edge, kept } = fakeEdge();
    vi.stubGlobal('caches', { default: edge });
    try {
      const { env, calls } = r2();
      const { ctx, waits } = context();
      await serveObject(request('/assets/app.js'), env, '/assets/app.js', ctx);
      await Promise.all(waits);
      const same = await serveObject(
        request('/assets/app.js', { headers: { 'If-None-Match': 'W/"abc"' } }),
        env,
        '/assets/app.js',
        ctx
      );
      expect(same.status).toBe(304);
      await serveObject(request('/assets/app.js', { method: 'HEAD' }), env, '/assets/app.js', ctx);
      await serveObject(request('/audio/clip.mp3', { headers: { Range: 'bytes=0-9' } }), env, '/audio/clip.mp3', ctx);
      expect(calls).toEqual(['get', 'head', 'head', 'get']);
      expect(kept.size).toBe(1);

      const missing = r2(false);
      await serveObject(request('/assets/gone.js'), missing.env, '/assets/gone.js', ctx);
      await Promise.all(waits);
      expect(kept.has('https://fluent.example/assets/gone.js')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
