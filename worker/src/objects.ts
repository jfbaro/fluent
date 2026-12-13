/**
 * Immutable, content-addressed objects stored in R2 and never overwritten.
 *   /assets/*    learner code, styles, icons, install manifest (public)
 *   /content/*   text shards (signed-in learners only)
 *   /releases/*  release manifests (signed-in learners only)
 *   /audio/*     pronunciation clips (signed-in learners only), with single-range support
 */
import type { Env } from './env.ts';
import { getUser } from './auth.ts';
import { fail } from './http.ts';

const TYPES: Record<string, string> = {
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg',
  html: 'text/html; charset=utf-8'
};

const OBJECT_PREFIXES = ['/assets/', '/content/', '/releases/', '/audio/'] as const;
const GATED = ['/content/', '/releases/', '/audio/'];

export function contentTypeFor(path: string): string {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return TYPES[ext] ?? 'application/octet-stream';
}

export function isObjectPath(path: string): boolean {
  return OBJECT_PREFIXES.some((p) => path.startsWith(p));
}

function parseRange(header: string | null, size: number): { offset: number; length: number } | 'invalid' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return 'invalid'; // multi-range or malformed: answered with 416
  const [, a, b] = m;
  let start: number;
  let end: number;
  if (a === '' && b === '') return 'invalid';
  if (a === '') {
    const suffix = Number(b);
    if (suffix === 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === '' ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { offset: start, length: end - start + 1 };
}

export async function serveObject(request: Request, env: Env, path: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'METHOD_NOT_ALLOWED');
  if (path.includes('..') || path.includes('//') || new URL(request.url).search) return fail(404, 'NOT_FOUND');
  const gated = GATED.some((p) => path.startsWith(p));
  if (gated && !(await getUser(request, env))) return fail(401, 'SIGNED_OUT', 'Sign in to continue.');

  const key = path.slice(1);
  // A full GET already returns metadata. Keep HEAD for conditional and audio-range requests,
  // where we need to decide the status before opening a response body.
  const metadataOnly =
    request.method === 'HEAD' ||
    request.headers.has('If-None-Match') ||
    (path.startsWith('/audio/') && request.headers.has('Range'));
  const full = metadataOnly ? null : await env.OBJECTS.get(key);
  const head = metadataOnly ? await env.OBJECTS.head(key) : full;
  if (!head) {
    // Short negative caching only, so a newly uploaded object is never hidden by a cached 404.
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const sha = head.customMetadata?.sha256 ?? head.etag;
  const etag = `"${sha}"`;
  const headers = new Headers({
    'Content-Type': contentTypeFor(path),
    'Cache-Control': `${gated ? 'private' : 'public'}, max-age=31536000, immutable`,
    ETag: etag,
    'Accept-Ranges': path.startsWith('/audio/') ? 'bytes' : 'none',
    'X-Content-Type-Options': 'nosniff'
  });
  if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });

  const range = path.startsWith('/audio/') ? parseRange(request.headers.get('Range'), head.size) : null;
  if (range === 'invalid') {
    headers.set('Content-Range', `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }
  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(head.size));
    return new Response(null, { status: 200, headers });
  }
  if (range) {
    const obj = await env.OBJECTS.get(key, { range });
    if (!obj) return fail(404, 'NOT_FOUND');
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
    headers.set('Content-Length', String(range.length));
    return new Response(obj.body, { status: 206, headers });
  }
  const obj = full ?? (await env.OBJECTS.get(key));
  if (!obj) return fail(404, 'NOT_FOUND');
  headers.set('Content-Length', String(head.size));
  return new Response(obj.body, { status: 200, headers });
}
