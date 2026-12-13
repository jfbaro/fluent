import { describe, expect, it } from 'vitest';
import { withEdgeCachePolicy } from './edge-cache.ts';

const PUBLIC = 'public, max-age=31536000, immutable';
const PRIVATE = 'private, max-age=31536000, immutable';
const EDGE = 'Cloudflare-CDN-Cache-Control';

function check(path: string, cacheControl: string, options: { method?: string; status?: number; cookie?: boolean } = {}) {
  const req = new Request('https://fluent.example' + path, { method: options.method ?? 'GET' });
  const headers = new Headers({ 'Cache-Control': cacheControl });
  if (options.cookie) headers.set('Set-Cookie', 'test=value');
  return withEdgeCachePolicy(req, new Response(null, { status: options.status ?? 200, headers }));
}

describe('shared edge cache boundary', () => {
  it('only allows successful public immutable learner assets, without changing browser headers', () => {
    const res = check('/assets/app.hash.js', PUBLIC);
    expect(res.headers.get(EDGE)).toContain('public');
    expect(res.headers.get('Cache-Control')).toBe(PUBLIC);
    expect(res.headers.get('Cache-Tag')).toBe('fluent-public-immutable');
    expect(check('/assets/app.hash.js', PUBLIC, { method: 'HEAD' }).headers.get(EDGE)).toContain('public');
    expect(check('/assets/app.hash.js', PUBLIC, { status: 304 }).headers.get(EDGE)).toContain('public');
  });

  it('fails closed even if another route mistakenly declares itself public', () => {
    for (const path of [
      '/', '/library', '/sw.js', '/privacy', '/admin/', '/admin/assets/app.js', '/api/v1/me',
      '/api/v1/auth/options', '/api/v1/publish/status', '/content/catalog.json',
      '/releases/manifest.json', '/audio/clip.mp3', '/assets/app.js?x=1', '/assets//app.js'
    ]) {
      const res = check(path, PUBLIC);
      expect(res.headers.get(EDGE), path).toBe('no-store');
      expect(res.headers.has('Cache-Tag'), path).toBe(false);
    }
  });

  it('never shares private, cookie-setting, partial, error or non-read responses', () => {
    const path = '/assets/app.js';
    const privateRes = check(path, PRIVATE);
    expect(privateRes.headers.get(EDGE)).toBe('no-store');
    expect(privateRes.headers.get('Cache-Control')).toBe(PRIVATE);
    for (const options of [{ cookie: true }, { status: 206 }, { status: 404 }, { status: 500 }, { method: 'POST' }]) {
      expect(check(path, PUBLIC, options).headers.get(EDGE)).toBe('no-store');
    }
  });
});
