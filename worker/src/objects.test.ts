// Decision 0019: every learner request reads R2 at most twice and never writes to it. With the Workers Free cap on
// requests a day, that keeps R2 reads under the free monthly allowance, so the account cannot be charged.
import { describe, expect, it, vi } from 'vitest';
import type { Env } from './env.ts';

vi.mock('./auth.ts', () => ({ getUser: async () => ({ id: 'u1', role: 'learner', status: 'active' }) }));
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
  return { env: { OBJECTS: bucket, DB: db } as unknown as Env, calls };
}

const request = (path: string, init: RequestInit = {}) => new Request(`https://fluent.example${path}`, init);

describe('R2 operations per request (decision 0019)', () => {
  const cases: [string, string, RequestInit, boolean][] = [
    ['a code file', '/assets/app.js', {}, true],
    ['a code file the phone already has', '/assets/app.js', { headers: { 'If-None-Match': '"abc"' } }, true],
    ['a HEAD request', '/assets/app.js', { method: 'HEAD' }, true],
    ['a missing object', '/assets/missing.js', {}, false],
    ['an audio clip', '/audio/clip.mp3', {}, true],
    ['part of an audio clip', '/audio/clip.mp3', { headers: { Range: 'bytes=0-1023' } }, true]
  ];
  for (const [what, path, init, exists] of cases) {
    it(`${what}: at most two reads, no writes`, async () => {
      const { env, calls } = r2(exists);
      await serveObject(request(path, init), env, path);
      expect(calls.length).toBeLessThanOrEqual(2);
      expect(calls.filter((c) => c === 'put' || c === 'delete' || c === 'list')).toEqual([]);
    });
  }

  it('the learner page: one read, no writes', async () => {
    const { env, calls } = r2();
    await serveLearnerHtml(request('/'), env);
    expect(calls).toEqual(['get']);
  });
});
