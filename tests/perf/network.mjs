#!/usr/bin/env node
/**
 * What the learner app asks the network for, and how long it waits, behind a stand-in for Cloudflare's edge
 * (decision 0073): a first install (sign in until offline ready), a later launch, and Download library. A launch that
 * asks for more than tools/quality/budgets.json allows fails the run (decision 0583); recordings do not count, because
 * how many are missing depends on what the Worker was started with.
 *
 * The stand-in runs in this script in front of the local Worker. Like Cloudflare it speaks HTTP/2 over TLS, so every
 * request shares one multiplexed connection as it does over HTTP/3, compresses text responses on the fly and turns a
 * strong ETag into a weak one (W/"..."). It holds every answer for DELAY_MS: the round trip to the edge plus the
 * Worker's trip to D1 and R2. It counts what crosses it: requests, status codes and compressed bytes.
 *
 *   npm run dev -- --owner owner@example.com      in another terminal (WORKER, default http://127.0.0.1:8787)
 *   DELAY_MS=100 RUNS=5 npm run test:network
 *
 * Download library needs recordings: the test fixtures have only five, so start the Worker with FLUENT_AUDIO_DIR and
 * FLUENT_AUDIO_MANIFESTS pointing at a library (tools/audio/audio-folders.mjs), or set BULK=0 to skip it.
 * Needs openssl for a throwaway certificate. Results go to build/quality/network.json. HTTP/2 here stands in for
 * HTTP/3: both multiplex; QUIC's quicker handshake and loss recovery are not modelled. Not a phone measurement.
 */
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { localWorkerUrl, workerPath } from '../../tools/release/local-worker.mjs';
import { completedLibrary } from './library-download.ts';

const WORKER = process.env.WORKER ?? 'http://127.0.0.1:8787';
const PORT = Number(process.env.EDGE_PORT ?? 8443);
const EDGE = `https://127.0.0.1:${PORT}`;
// The shared helpers read BASE when they load: the browser talks to the edge, never to the Worker directly.
process.env.BASE = EDGE;
const { PHONE, ROOT, chromiumLaunchOptions, offlineReady, quietPrompts, signIn, uniqueEmail, wait } =
  await import('../support/fluent.ts');

const DELAY_MS = Number(process.env.DELAY_MS ?? 100);
const RUNS = Number(process.env.RUNS ?? 3);
const BULK = process.env.BULK !== '0';

// ---------- The stand-in for Cloudflare's edge ----------

/** Content types Cloudflare compresses (developers.cloudflare.com/speed/optimization/content/compression) */
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|manifest\+json)|image\/svg\+xml)/;
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection']);

function throwawayCertificate() {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-edge-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1'
    ],
    { stdio: 'ignore' }
  );
  const pem = readFileSync(cert);
  // Chromium trusts this one key (--ignore-certificate-errors-spki-list) and caches as it would for a real site;
  // with a plain certificate error it would cache nothing.
  const spki = createHash('sha256')
    .update(createPublicKey(pem).export({ type: 'spki', format: 'der' }))
    .digest('base64');
  return { key: readFileSync(key), cert: pem, spki };
}

function startEdge({ key, cert }, log) {
  const upstream = localWorkerUrl(WORKER);
  const server = http2.createSecureServer({ key, cert, allowHTTP1: true });
  server.on('request', (req, res) => {
    const path = workerPath(req.url);
    if (!path) {
      res.writeHead(400).end();
      return;
    }
    const startedAt = Date.now();
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !HOP_BY_HOP.has(k)) headers[k] = v;
    headers.host = upstream.host;
    // The Worker checks that writes come from its own origin, which it sees as the upstream one.
    if (headers.origin) headers.origin = upstream.origin;
    delete headers['accept-encoding'];
    const accepts = String(req.headers['accept-encoding'] ?? '');
    const forward = http.request(upstream, { path, method: req.method, headers }, (answer) => {
      const chunks = [];
      answer.on('data', (c) => chunks.push(c));
      answer.on('end', () => {
        let body = Buffer.concat(chunks);
        const out = {};
        for (const [k, v] of Object.entries(answer.headers)) if (!HOP_BY_HOP.has(k)) out[k] = v;
        if (out.location) out.location = String(out.location).replace(upstream.origin, EDGE);
        const compress =
          [200, 403, 404].includes(answer.statusCode) &&
          COMPRESSIBLE.test(String(out['content-type'] ?? '')) &&
          body.length >= 50 &&
          !String(out['cache-control'] ?? '').includes('no-transform');
        const encoding =
          compress && /\bbr\b/.test(accepts) ? 'br' : compress && /\bgzip\b/.test(accepts) ? 'gzip' : null;
        if (encoding) {
          body =
            encoding === 'br'
              ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
              : zlib.gzipSync(body);
          out['content-encoding'] = encoding;
          out['content-length'] = String(body.length);
          if (out.etag && !String(out.etag).startsWith('W/')) out.etag = `W/${out.etag}`;
        }
        setTimeout(() => {
          res.writeHead(answer.statusCode, out);
          res.end(req.method === 'HEAD' ? undefined : body);
          log.push({
            path: req.url,
            method: req.method,
            status: answer.statusCode,
            bytes: req.method === 'HEAD' ? 0 : body.length,
            priority: req.headers.priority ?? null,
            ms: Date.now() - startedAt
          });
        }, DELAY_MS);
      });
    });
    forward.on('error', (e) => {
      res.writeHead(502);
      res.end(String(e));
    });
    req.pipe(forward);
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

// ---------- Journeys ----------

const kind = (path) => (path === '/' ? 'page' : path === '/sw.js' ? 'sw.js' : path.split('/')[1]);

/** What crossed the edge since the last call: requests and compressed bytes, by kind of file and status */
function counter(log) {
  let from = 0;
  return () => {
    const part = log.slice(from);
    from = log.length;
    const by = {};
    for (const r of part) {
      const k = `${kind(r.path)} ${r.status}`;
      by[k] ??= { requests: 0, bytes: 0 };
      by[k].requests++;
      by[k].bytes += r.bytes;
    }
    return { requests: part.length, bytes: part.reduce((s, r) => s + r.bytes, 0), by };
  };
}

async function oneRun(browser, log) {
  const take = counter(log);
  const ctx = await browser.newContext(PHONE);
  await quietPrompts(ctx);
  try {
    const page = await ctx.newPage();
    take();
    let t = Date.now();
    await signIn(page, uniqueEmail('network'), undefined, { httpCache: true });
    const firstCardMs = Date.now() - t;
    await offlineReady(page, 120_000);
    const install = { firstCardMs, offlineReadyMs: Date.now() - t };
    await wait(6000); // the first usage upload and the browser's own check of /sw.js
    Object.assign(install, take());

    await page.close();
    await wait(1000);
    take();
    const again = await ctx.newPage();
    t = Date.now();
    await again.goto(`${EDGE}/`);
    await again.waitForSelector('article.card');
    const launch = { firstCardMs: Date.now() - t };
    await wait(8000); // the update check and the app's own update() of the service worker, 5 s in
    Object.assign(launch, take());

    if (!BULK) return { install, launch };
    await again.goto(`${EDGE}/settings/downloads`);
    const button = again.getByRole('button', { name: 'Download library' });
    await button.waitFor();
    await wait(1000);
    take();
    t = Date.now();
    await button.click();
    await completedLibrary(again).waitFor({ timeout: 600_000 });
    const library = { doneMs: Date.now() - t, ...take() };
    return { install, launch, library };
  } finally {
    await ctx.close();
  }
}

/** Nearest-rank quantiles of one timing across runs */
function spread(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const q = (p) => sorted[Math.ceil(p * sorted.length) - 1];
  return { median: q(0.5), p95: q(0.95), min: sorted[0], max: sorted.at(-1), runs: sorted.length };
}

const certificate = throwawayCertificate();
const log = [];
const edge = await startEdge(certificate, log);
const browser = await chromium.launch({
  ...chromiumLaunchOptions(),
  args: [`--ignore-certificate-errors-spki-list=${certificate.spki}`]
});
const browserVersion = browser.version();
const runs = [];
try {
  for (let i = 0; i < RUNS; i++) runs.push(await oneRun(browser, log));
} finally {
  await browser.close();
  edge.close();
}

const timings = {};
for (const [part, key] of [
  ['install', 'firstCardMs'],
  ['install', 'offlineReadyMs'],
  ['launch', 'firstCardMs'],
  ['library', 'doneMs']
])
  if (runs[0][part]) timings[`${part}.${key}`] = spread(runs.map((r) => r[part][key]));
const result = {
  measuredAt: new Date().toISOString(),
  commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim(),
  browser: `Chromium ${browserVersion}`,
  edge: { protocol: 'HTTP/2 over TLS, one connection', delayMs: DELAY_MS, compression: 'brotli 4, ETag made weak' },
  timings,
  firstRun: runs[0]
};
mkdirSync(join(ROOT, 'build/quality'), { recursive: true });
writeFileSync(join(ROOT, 'build/quality/network.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

const limits = JSON.parse(readFileSync(join(ROOT, 'tools/quality/budgets.json'), 'utf8'))['launch behind the edge'];
for (const { launch } of runs) {
  const asked = Object.entries(launch.by).filter(([what]) => !what.startsWith('audio '));
  for (const [unit, limit] of Object.entries(limits)) {
    const used = asked.reduce((sum, [, count]) => sum + count[unit], 0);
    if (used <= limit) continue;
    console.error(
      `A later launch used ${used} ${unit}; the limit is ${limit}: ${JSON.stringify(Object.fromEntries(asked))}`
    );
    process.exitCode = 1;
  }
}
