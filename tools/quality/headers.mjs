#!/usr/bin/env node
/**
 * Security headers on what the Worker serves: the learner and admin documents, the service worker, a hashed asset
 * and an API answer. The expectations are written out here on purpose, apart from packages/shared/src/security.ts,
 * so that weakening a header there fails this check until someone changes both.
 *
 *   BASE=http://127.0.0.1:8787 node tools/quality/headers.mjs
 */
import { BASE } from '../../tests/support/fluent.ts';

const EVERYWHERE = {
  'x-content-type-options': /^nosniff$/,
  'strict-transport-security': /max-age=(\d{8,})/, // at least 10,000,000 seconds (about 4 months)
  'referrer-policy': /^(same-origin|strict-origin|no-referrer|strict-origin-when-cross-origin)$/,
  'x-frame-options': /^DENY$/,
  'cross-origin-opener-policy': /^same-origin$/,
  'permissions-policy': /camera=\(\).*microphone=\(\)/
};

/** CSP directives every document must have, and sources no directive may allow */
const CSP_REQUIRED = {
  'default-src': "'self'",
  'base-uri': "'none'",
  'frame-ancestors': "'none'",
  'form-action': "'self'"
};
const CSP_FORBIDDEN = ["'unsafe-eval'", "'unsafe-hashes'", "'wasm-unsafe-eval'", 'http:', '*'];
/** Images and media may come from data: and blob: URLs; scripts and frames may not */
const CSP_NO_DATA = ['default-src', 'script-src', 'frame-src', 'worker-src', 'object-src'];

const failures = [];
const fail = (what, why) => failures.push(`${what}: ${why}`);

async function get(path) {
  const res = await fetch(`${BASE}${path}`, { redirect: 'manual' });
  if (res.status >= 400) fail(path, `answered ${res.status}`);
  return res;
}

function common(path, res) {
  if (!path.startsWith('/assets/') && !/private|no-store/.test(res.headers.get('cache-control') ?? ''))
    fail(path, 'mutable and private responses must bypass the shared cache');
  for (const [name, re] of Object.entries(EVERYWHERE)) {
    const v = res.headers.get(name);
    if (v === null) fail(path, `no ${name}`);
    else if (!re.test(v)) fail(path, `${name} is "${v}"`);
  }
}

function csp(path, res) {
  const header = res.headers.get('content-security-policy');
  if (!header) return fail(path, 'no Content-Security-Policy');
  const directives = Object.fromEntries(
    header
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((d) => d[0])
      .map(([name, ...sources]) => [name, sources])
  );
  for (const [name, source] of Object.entries(CSP_REQUIRED))
    if (!directives[name]?.includes(source)) fail(path, `CSP ${name} must be ${source}`);
  const scripts = directives['script-src'] ?? directives['default-src'] ?? [];
  if (scripts.includes("'unsafe-inline'")) fail(path, "CSP script-src allows 'unsafe-inline'");
  for (const [name, sources] of Object.entries(directives))
    for (const bad of [...CSP_FORBIDDEN, ...(CSP_NO_DATA.includes(name) ? ['data:', 'blob:'] : [])])
      if (sources.includes(bad)) fail(path, `CSP ${name} allows ${bad}`);
}

const learner = await get('/');
common('/', learner);
csp('/', learner);

const admin = await get('/admin/');
common('/admin/', admin);
csp('/admin/', admin);

for (const path of ['/admin', '/privacy', '/api/v1/me', '/api/v1/not-found', '/audio/missing.mp3']) {
  common(path, await fetch(BASE + path, { redirect: 'manual' }));
}

const sw = await get('/sw.js');
common('/sw.js', sw);
if (!/no-cache|max-age=0/.test(sw.headers.get('cache-control') ?? ''))
  fail('/sw.js', 'must be revalidated on every check (Cache-Control no-cache)');

const asset = /src="(\/assets\/[^"]+\.js)"/.exec(await learner.text())?.[1];
if (!asset) fail('/', 'no hashed script found in the learner document');
else {
  const res = await get(asset);
  common(asset, res);
  if (!/immutable/.test(res.headers.get('cache-control') ?? '')) fail(asset, 'a hashed asset should be immutable');
}

const api = await get('/api/v1/auth/options');
common('/api/v1/auth/options', api);
if (!/no-store/.test(api.headers.get('cache-control') ?? ''))
  fail('/api/v1/auth/options', 'API answers must be no-store');

if (failures.length) {
  console.error(`Security headers:\n${failures.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('Security headers: every document, the service worker, a hashed asset and the API answer are covered.');
