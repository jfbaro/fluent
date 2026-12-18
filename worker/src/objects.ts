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
import { audioPassCookie, hasAudioPass } from './audio-pass.ts';
import { fail, notModified } from './http.ts';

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

/**
 * The trips a request made, as a Server-Timing header: `pass` (the recordings pass let it through), `session` (the
 * session looked up in D1), `edge` (Cloudflare's cache at this location had the file) and `r2` (the bucket), with their
 * time. D1 and R2 are far from a phone in Brazil (decision 0073), so these name where a file's wait goes. Browsers show
 * them in the developer tools, and npm run test:network adds a modelled delay for each trip (decision 0250).
 */
class Trips {
  private readonly entries: string[] = [];

  note(name: string): void {
    this.entries.push(name);
  }

  async time<T>(name: string, trip: Promise<T>): Promise<T> {
    const started = Date.now();
    const result = await trip;
    this.entries.push(`${name};dur=${Date.now() - started}`);
    return result;
  }

  header(): string {
    return this.entries.join(', ');
  }
}

/**
 * Cloudflare's cache at the location that took the request (decision 0250). It keeps nothing on workers.dev, and
 * there is none outside Cloudflare (unit tests). Every file is named by its digest and never changes, so a copy there
 * is always right, and only this Worker reads it, after its own checks.
 */
function edgeCache(): Cache | null {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default ?? null;
}

/**
 * Recordings are kept by the service worker, which verifies each one. A copy in the browser's HTTP cache as well
 * would hold the whole library twice on the phone, so recordings are never stored there (decision 0250). Everything
 * else is public and immutable: the page fetches the code first and the service worker then keeps it without
 * downloading it again (decision 0073).
 */
const phoneCaching = (gated: boolean) => (gated ? 'private, no-store' : 'public, max-age=31536000, immutable');

export async function serveObject(request: Request, env: Env, path: string, ctx?: ExecutionContext): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'METHOD_NOT_ALLOWED');
  if (path.includes('..') || path.includes('//') || new URL(request.url).search) return fail(404, 'NOT_FOUND');
  const gated = GATED.some((p) => path.startsWith(p));
  const trips = new Trips();
  let newPass: string | null = null;
  if (gated) {
    const now = Date.now();
    if (await hasAudioPass(request, env, now)) trips.note('pass');
    else if (await trips.time('session', getUser(request, env))) newPass = await audioPassCookie(env, now);
    else return fail(401, 'SIGNED_OUT', 'Sign in to continue.');
  }
  const response = await objectResponse(request, env, path, gated, trips, ctx);
  response.headers.set('Server-Timing', trips.header());
  if (newPass) response.headers.append('Set-Cookie', newPass);
  return response;
}

async function objectResponse(
  request: Request,
  env: Env,
  path: string,
  gated: boolean,
  trips: Trips,
  ctx?: ExecutionContext
): Promise<Response> {
  const key = path.slice(1);
  const ranged = path.startsWith('/audio/') && request.headers.has('Range');
  const whole = request.method === 'GET' && !ranged;
  const headersFor = (etag: string) =>
    new Headers({
      'Content-Type': contentTypeFor(path),
      'Cache-Control': phoneCaching(gated),
      ETag: etag,
      'Accept-Ranges': path.startsWith('/audio/') ? 'bytes' : 'none',
      'X-Content-Type-Options': 'nosniff'
    });

  const edge = whole ? edgeCache() : null;
  const edgeKey = new URL(path, request.url).toString();
  const kept = await edge?.match(edgeKey);
  if (kept) {
    trips.note('edge');
    const headers = headersFor(kept.headers.get('ETag') ?? '');
    if (notModified(request, headers.get('ETag')!)) {
      await kept.body?.cancel();
      return new Response(null, { status: 304, headers });
    }
    const length = kept.headers.get('Content-Length');
    if (length) headers.set('Content-Length', length);
    return new Response(kept.body, { status: 200, headers });
  }

  // A whole file needs one R2 call, because the bytes come with their metadata. Each R2 call is a trip from the
  // Cloudflare location near the phone to the bucket, so a second one would add its time to every file (decision
  // 0073). A HEAD request and a byte range need the size first.
  const object: R2Object | R2ObjectBody | null = await trips.time(
    'r2',
    whole ? env.OBJECTS.get(key) : env.OBJECTS.head(key)
  );
  if (!object) {
    // Short negative caching only, so a newly uploaded object is never hidden by a cached 404.
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  let body = 'body' in object ? (object as R2ObjectBody).body : null;
  const etag = `"${object.customMetadata?.sha256 ?? object.etag}"`;
  const headers = headersFor(etag);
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
    const part = await trips.time('r2', env.OBJECTS.get(key, { range }));
    if (!part) return fail(404, 'NOT_FOUND');
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    headers.set('Content-Length', String(range.length));
    return new Response(part.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  if (edge && ctx && body) {
    // The next phone at this location gets the file from here, without the trip to R2. The copy carries no cookie
    // and is public to the cache only: every request still passes this Worker's checks first.
    const [toPhone, toEdge] = body.tee();
    body = toPhone;
    const copy = new Headers({
      'Content-Type': headers.get('Content-Type')!,
      'Content-Length': String(object.size),
      ETag: etag,
      'Cache-Control': 'public, max-age=31536000, immutable'
    });
    ctx.waitUntil(edge.put(edgeKey, new Response(toEdge, { headers: copy })).catch(() => undefined));
  }
  return new Response(body, { status: 200, headers });
}
