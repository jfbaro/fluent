/**
 * Explicit shared-edge caching boundary. See docs/operations/edge-performance.md (13 December 2026).
 * Workers Cache can serve hits without invoking authentication, routing or header middleware.
 * Only public, immutable learner assets may enter it initially. Browser cache policy is separate.
 */
export function withEdgeCachePolicy(request: Request, response: Response): Response {
  const url = new URL(request.url);
  const eligible =
    (request.method === 'GET' || request.method === 'HEAD') &&
    url.pathname.startsWith('/assets/') &&
    !url.pathname.includes('..') &&
    !url.pathname.includes('//') &&
    !url.search &&
    (response.status === 200 || response.status === 304) &&
    response.headers.get('Cache-Control') === 'public, max-age=31536000, immutable' &&
    !response.headers.has('Set-Cookie');

  // This header has precedence at Cloudflare. Do not change the browser's private cache or SW policy.
  response.headers.set(
    'Cloudflare-CDN-Cache-Control',
    eligible ? 'public, max-age=31536000, immutable, must-revalidate' : 'no-store'
  );
  if (eligible) response.headers.set('Cache-Tag', 'fluent-public-immutable');
  else response.headers.delete('Cache-Tag');
  return response;
}
