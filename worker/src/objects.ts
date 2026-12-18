/**
 * Immutable, content-addressed objects stored in R2 and never overwritten.
 *   /assets/*    learner code, styles, icons, install manifest (public)
 *   /content/*   text shards (public)
 *   /releases/*  release manifests (public)
 *   /audio/*     pronunciation clips (signed-in learners only), with single-range support
 *
 * Everything but the recordings is built from the public repository, so it needs no session. A phone whose session
 * ended must still take every new release: a page from before decision 0106 cannot ask to sign in again, and would
 * stay on its release for good (decision 0113, R112). Only the recordings cost money to serve.
 */
import type { Env } from './env.ts';
import { getUser } from './auth.ts';
import { bulkPaused } from './high-load.ts';
import { hasClipPass } from './clip-pass.ts';
import { SESSION_COOKIE } from './sessions.ts';
import { fail, readCookie, notModified } from './http.ts';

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
const GATED = ['/audio/'];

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

export async function serveObject(
  request: Request,
  env: Env,
  path: string,
  ctx?: Pick<ExecutionContext, 'waitUntil'>
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'METHOD_NOT_ALLOWED');
  if (path.includes('..') || path.includes('//') || new URL(request.url).search) return fail(404, 'NOT_FOUND');
  const gated = GATED.some((p) => path.startsWith(p));
  if (gated) {
    if (!(await hasClipPass(request, env, readCookie(request, env, SESSION_COOKIE))) && !(await getUser(request, env)))
      return fail(401, 'SIGNED_OUT', 'Sign in to continue.');
    if (request.headers.get('X-Fluent-Download') === 'library' && (await bulkPaused(env)))
      return fail(503, 'LIBRARY_PAUSED', 'Library download paused.', 3600);
    if (
      ctx &&
      typeof caches !== 'undefined' &&
      request.method === 'GET' &&
      !request.headers.has('Range') &&
      !request.headers.has('If-None-Match')
    ) {
      const cache = await caches.open('fluent-audio-v1').catch(() => null);
      if (cache) {
        // The key contains no cookies. Only the internal copy is shareable, never the HTTP response.
        const key = new Request(request.url);
        const hit = await cache.match(key).catch(() => null);
        if (hit?.status === 200) {
          const result = new Response(hit.body, hit);
          result.headers.set('Cache-Control', 'private, max-age=31536000, immutable');
          return result;
        }
        const result = await readFile(request, env, path, true);
        if (result.status === 200) {
          const copy = result.clone();
          copy.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          ctx.waitUntil(cache.put(key, copy).catch(() => undefined));
        }
        return result;
      }
    }
  }
  return readFile(request, env, path, gated);
}

async function readFile(request: Request, env: Env, path: string, gated: boolean) {
  const key = path.slice(1);
  const ranged = gated && request.headers.has('Range');
  // A whole file needs one R2 call, because the bytes come with their metadata. Each R2 call is a trip from the
  // Cloudflare location near the phone to the bucket, so a second one would add its time to every file (decision
  // 0073). A HEAD request and a byte range need the size first.
  const object: R2Object | R2ObjectBody | null =
    request.method === 'GET' && !ranged ? await env.OBJECTS.get(key) : await env.OBJECTS.head(key);
  if (!object) {
    // Short negative caching only, so a newly uploaded object is never hidden by a cached 404.
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const body = 'body' in object ? (object as R2ObjectBody).body : null;
  const sha = object.customMetadata?.sha256 ?? object.etag;
  const etag = `"${sha}"`;
  const headers = new Headers({
    'Content-Type': contentTypeFor(path),
    'Cache-Control': `${gated ? 'private' : 'public'}, max-age=31536000, immutable`,
    ETag: etag,
    'Accept-Ranges': path.startsWith('/audio/') ? 'bytes' : 'none',
    'X-Content-Type-Options': 'nosniff'
  });
  if (notModified(request, etag)) {
    await body?.cancel();
    return new Response(null, { status: 304, headers });
  }

  const range = ranged ? parseRange(request.headers.get('Range'), object.size) : null;
  if (range === 'invalid') {
    headers.set('Content-Range', `bytes */${object.size}`);
    return new Response(null, { status: 416, headers });
  }
  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(object.size));
    return new Response(null, { status: 200, headers });
  }
  if (range) {
    const part = await env.OBJECTS.get(key, { range });
    if (!part) return fail(404, 'NOT_FOUND');
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    headers.set('Content-Length', String(range.length));
    return new Response(part.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(body, { status: 200, headers });
}
