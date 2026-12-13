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

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', ...headers }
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

/** Reads a JSON object, limiting actual UTF-8 bytes before retaining or parsing the full body. */
export async function readJson<T = Record<string, unknown>>(request: Request, maxBytes = 16_384): Promise<T> {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          // Stop consuming an oversized stream. Cancellation failure must not mask the 413.
          void reader.cancel().catch(() => undefined);
          throw new HttpError(413, 'BODY_TOO_LARGE');
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }
  try {
    const value = JSON.parse(text) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value as T;
  } catch {
    throw new HttpError(400, 'INVALID_JSON');
  }
}

export function str(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  return v.length > 0 && v.length <= max ? v : null;
}
