/** Response helpers and the security headers applied to every Worker response. */

const BASE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};

export const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

export function withSecurityHeaders(response: Response, extra: Record<string, string> = {}): Response {
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...BASE_HEADERS, ...extra })) res.headers.set(k, v);
  if ((res.headers.get('Content-Type') ?? '').startsWith('text/html')) res.headers.set('Content-Security-Policy', HTML_CSP);
  if (res.headers.get('Strict-Transport-Security') === null) res.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return res;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', ...headers }
  });
}

export function fail(status: number, error: string, message = error): Response {
  return json({ error, message }, status);
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message = code
  ) {
    super(message);
  }
}

/** Reads a JSON body with a size cap. Throws HttpError on malformed input. */
export async function readJson<T = Record<string, unknown>>(request: Request, maxBytes = 16_384): Promise<T> {
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE');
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
