/** Response helpers and the security headers applied to every Worker response. */
import { BASE_HEADERS, HTML_CSP } from '@fluent/shared/security';
import type { Env } from './env.ts';

/**
 * Cookies are `__Host-` prefixed, Secure and HttpOnly. The local dev server (dev-log, plain http) drops the
 * prefix and Secure, because Safari keeps no Secure cookie from http://localhost; nothing else differs.
 */
export function cookieName(env: Env, name: string): string {
  return env.OTP_DELIVERY === 'dev-log' ? name : `__Host-${name}`;
}

export function setCookie(
  env: Env,
  name: string,
  value: string,
  { maxAgeS, sameSite }: { maxAgeS: number; sameSite: 'Lax' | 'Strict' }
): string {
  return `${cookieName(env, name)}=${value}; Path=/; HttpOnly;${env.OTP_DELIVERY === 'dev-log' ? '' : ' Secure;'} SameSite=${sameSite}; Max-Age=${maxAgeS}`;
}

export function readCookie(request: Request, env: Env, name: string): string | null {
  const wanted = cookieName(env, name);
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === wanted) return v.join('=');
  }
  return null;
}

export function withSecurityHeaders(response: Response, extra: Record<string, string> = {}): Response {
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...BASE_HEADERS, ...extra })) res.headers.set(k, v);
  if ((res.headers.get('Content-Type') ?? '').startsWith('text/html'))
    res.headers.set('Content-Security-Policy', HTML_CSP);
  if (res.headers.get('Strict-Transport-Security') === null)
    res.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return res;
}

/**
 * Whether a conditional GET or HEAD can be answered 304 Not Modified: the request's If-None-Match names `etag`, or is
 * `*`. Tags are compared weakly, as RFC 9110 requires for If-None-Match: Cloudflare turns a strong ETag into a weak one
 * (W/"...") when it compresses a response, and the browser sends that weak tag back (R71, decision 0073).
 */
export function notModified(request: Request, etag: string): boolean {
  const tags = request.headers.get('If-None-Match')?.match(/\*|(?:W\/)?"[^"]*"/g) ?? [];
  const opaque = (tag: string) => tag.replace(/^W\//, '');
  return tags.some((tag) => tag === '*' || opaque(tag) === opaque(etag));
}

/**
 * Lets `work` finish after the answer has gone where the runtime allows it (`waitUntil`); its failure never reaches
 * the person. Counters, alerts and edge copies are kept this way, off the request's own path.
 */
export function afterAnswer(
  ctx: Partial<Pick<ExecutionContext, 'waitUntil'>> | undefined,
  work: Promise<unknown>
): void {
  const quiet = work.catch(() => undefined);
  ctx?.waitUntil?.(quiet);
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return jsonText(JSON.stringify(data), status, headers);
}

/** A JSON body already written as text, for a large answer that copies stored JSON without parsing it */
export function jsonText(text: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(text, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, ' + NO_STORE, ...headers }
  });
}

export function fail(status: number, error: string, message = error, retryAfter?: number): Response {
  return retryAfter
    ? json({ error, message, retryAfter }, status, { 'Retry-After': String(retryAfter) })
    : json({ error, message }, status);
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message = code,
    /** Seconds until the request may be repeated, sent as Retry-After */
    readonly retryAfter?: number
  ) {
    super(message);
  }
}

/** Count bytes even on streams with no declared length. A short declaration cannot raise the limit. */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  let buffer = new Uint8Array(Math.min(maxBytes, 16384));
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return buffer.subarray(0, size);
      const next = size + value.byteLength;
      if (next > maxBytes) {
        void reader.cancel().catch(() => undefined); // A failed cancellation must not hide the 413.
        throw new HttpError(413, 'BODY_TOO_LARGE');
      }
      if (next > buffer.length) {
        const larger = new Uint8Array(Math.min(maxBytes, Math.max(next, buffer.length * 2)));
        larger.set(buffer);
        buffer = larger;
      }
      buffer.set(value, size);
      size = next;
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseJsonObject<T>(text: string): T {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as T;
  } catch {
    // Malformed and non-object inputs have the same public error.
  }
  throw new HttpError(400, 'INVALID_JSON');
}

/** Reads a JSON object with a limit in UTF-8 bytes. */
export async function readJson<T = Record<string, unknown>>(request: Request, maxBytes = 16_384): Promise<T> {
  const body = await readBody(request, maxBytes);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(body);
  } catch {
    throw new HttpError(400, 'INVALID_JSON');
  }
  return parseJsonObject<T>(text);
}

export function str(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  return v.length > 0 && v.length <= max ? v : null;
}

/** The longest a request waits on an outside service with no timing of its own (Google, GitHub) */
export const OUTSIDE_CALL_MS = 8_000;

/** A file the browser keeps but checks before every use: its ETag turns an unchanged copy into a 304 */
export const REVALIDATE = 'no-cache, max-age=0, must-revalidate';

/** Content-addressed bytes that anyone may keep for a year: the URL changes when the bytes do */
export const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Content-addressed bytes behind the learner's pass (audio): kept for a year by the browser only */
export const IMMUTABLE_PRIVATE = 'private, max-age=31536000, immutable';

/** Nothing is kept anywhere */
export const NO_STORE = 'no-store';

/** A plain 404 that no cache keeps */
export function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': NO_STORE } });
}

/**
 * Workers Cache runs before the Worker (0238). Only public release bytes can skip the router; everything else is
 * private. A response that asks to be revalidated stays revalidatable, so its ETag still saves the download.
 */
export function edgePolicy(path: string, response: Response): Response {
  const headers = response.headers;
  headers.delete('Cloudflare-CDN-Cache-Control');
  headers.delete('CDN-Cache-Control');
  const policy = headers.get('Cache-Control') ?? '';
  if (
    /^\/(?:assets|content|releases|admin\/assets)\//.test(path) &&
    (response.status === 200 || response.status === 304) &&
    !headers.has('Set-Cookie') &&
    policy === IMMUTABLE
  )
    return response;
  if (policy.startsWith('private,') && path.startsWith('/audio/')) return response;
  if (policy.includes('no-cache')) headers.set('Cache-Control', 'private, ' + policy);
  else if (
    (response.ok || response.status === 304) &&
    headers.has('ETag') &&
    /max-age=0\b|must-revalidate/.test(policy)
  )
    headers.set('Cache-Control', 'private, ' + REVALIDATE);
  else headers.set('Cache-Control', 'private, ' + NO_STORE);
  return response;
}
