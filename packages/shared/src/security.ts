/**
 * Security headers for Fluent documents. The Worker sends them on every response, and the learner
 * service worker adds them to the HTML snapshot it serves, so an installed app runs under the same
 * Content Security Policy as a page fresh from the network.
 */

export const BASE_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};

export const HTML_CSP = [
  "default-src 'self'",
  // Cloudflare Turnstile, the human check on the sign-in screens (decision 0014)
  "script-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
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

/** Headers for an HTML document */
export function documentHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { 'Content-Type': 'text/html; charset=utf-8', ...BASE_HEADERS, 'Content-Security-Policy': HTML_CSP, ...extra };
}
