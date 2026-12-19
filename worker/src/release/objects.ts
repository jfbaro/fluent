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
import type { Env } from '../env.ts';
import { getUser } from '../sign-in/auth.ts';
import { bulkPaused } from '../operations/high-load.ts';
import { byteRange, contentRange, contentTypeFor } from '@fluent/shared/served-files';
import { hasClipPass } from './clip-pass.ts';
import { SESSION_COOKIE } from '../sign-in/sessions.ts';
import { fail, readCookie, notModified, IMMUTABLE, IMMUTABLE_PRIVATE, notFound } from '../http.ts';

const OBJECT_PREFIXES = ['/assets/', '/content/', '/releases/', '/audio/'] as const;
const GATED = ['/audio/'];

export function isObjectPath(path: string): boolean {
  return OBJECT_PREFIXES.some((p) => path.startsWith(p));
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
          result.headers.set('Cache-Control', IMMUTABLE_PRIVATE);
          return result;
        }
        const result = await readFile(request, env, path, true);
        if (result.status === 200) {
          const copy = result.clone();
          copy.headers.set('Cache-Control', IMMUTABLE);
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
    return notFound();
  }
  const body = 'body' in object ? (object as R2ObjectBody).body : null;
  const sha = object.customMetadata?.sha256 ?? object.etag;
  const etag = `"${sha}"`;
  const headers = new Headers({
    'Content-Type': contentTypeFor(path),
    'Cache-Control': gated ? IMMUTABLE_PRIVATE : IMMUTABLE,
    ETag: etag,
    'Accept-Ranges': path.startsWith('/audio/') ? 'bytes' : 'none',
    'X-Content-Type-Options': 'nosniff'
  });
  if (notModified(request, etag)) {
    await body?.cancel();
    return new Response(null, { status: 304, headers });
  }

  const range = ranged ? byteRange(request.headers.get('Range'), object.size) : null;
  if (range === 'invalid') {
    headers.set('Content-Range', contentRange(null, object.size));
    return new Response(null, { status: 416, headers });
  }
  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(object.size));
    return new Response(null, { status: 200, headers });
  }
  if (range) {
    const part = await env.OBJECTS.get(key, { range });
    if (!part) return fail(404, 'NOT_FOUND');
    headers.set('Content-Range', contentRange(range, object.size));
    headers.set('Content-Length', String(range.length));
    return new Response(part.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(body, { status: 200, headers });
}
