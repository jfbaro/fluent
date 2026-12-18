#!/usr/bin/env node
/**
 * What the learner app asks the network for, and how long it waits, behind a stand-in for Cloudflare's edge
 * (decision 0073): a first install (sign in until offline ready), a later launch, and Download library.
 *
 * The stand-in runs in this script in front of the local Worker. Like Cloudflare it speaks HTTP/2 over TLS, so every
 * request shares one multiplexed connection as it does over HTTP/3, compresses text responses on the fly and turns a
 * strong ETag into a weak one (W/"..."). It holds every answer for DELAY_MS, the round trip from the phone to the
 * edge, and adds the Worker's own trips, which the local D1 and R2 answer at once: D1_MS when the Worker's
 * Server-Timing names a session lookup and R2_MS for each read of the bucket (decision 0250). It counts what crosses
 * it: requests, status codes and compressed bytes.
 *
 *   npm run dev -- --owner owner@example.com      in another terminal (WORKER, default http://127.0.0.1:8787)
 *   DELAY_MS=100 RUNS=5 npm run test:network
 *   DELAY_MS=16 D1_MS=124 R2_MS=174 npm run test:network     a phone in São Paulo, measured on 18 December 2026
 *
 * Download library needs recordings: the test fixtures have only five, so start the Worker with FLUENT_AUDIO_DIR and
 * FLUENT_AUDIO_MANIFESTS pointing at a library (tools/audio/audio-folders.mjs), or set BULK=0 to skip it.
 * Needs openssl for a throwaway certificate. Results go to build/quality/network.json. HTTP/2 here stands in for
 * HTTP/3: both multiplex; QUIC's quicker handshake and loss recovery are not modelled. Not a phone measurement.
 */
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { completedLibrary } from './library-download.ts';

const WORKER = process.env.WORKER ?? 'http://127.0.0.1:8787';
const PORT = Number(process.env.EDGE_PORT ?? 8443);
const EDGE = `https://127.0.0.1:${PORT}`;
// The shared helpers read BASE when they load: the browser talks to the edge, never to the Worker directly.
process.env.BASE = EDGE;
const { PHONE, ROOT, chromiumLaunchOptions, offlineReady, quietPrompts, signIn, uniqueEmail, wait } =
  await import('../support/fluent.ts');

const DELAY_MS = Number(process.env.DELAY_MS ?? 100);
const D1_MS = Number(process.env.D1_MS ?? 0);
const R2_MS = Number(process.env.R2_MS ?? 0);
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

/** The time the Worker's trips would take from a Cloudflare location far from D1 and R2, from its Server-Timing */
function tripsMs(serverTiming) {
  const names = String(serverTiming ?? '')
    .split(',')
    .map((entry) => entry.split(';')[0].trim());
  return names.reduce((ms, name) => ms + (name === 'session' ? D1_MS : name === 'r2' ? R2_MS : 0), 0);
}

function startEdge({ key, cert }, log) {
  const upstream = new URL(WORKER);
  const server = http2.createSecureServer({ key, cert, allowHTTP1: true });
  server.on('request', (req, res) => {
    const startedAt = Date.now();
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !HOP_BY_HOP.has(k)) headers[k] = v;
    headers.host = upstream.host;
    // The Worker checks that writes come from its own origin, which it sees as the upstream one.
    if (headers.origin) headers.origin = upstream.origin;
    delete headers['accept-encoding'];
    const accepts = String(req.headers['accept-encoding'] ?? '');
    const forward = http.request(new URL(req.url, WORKER), { method: req.method, headers }, (answer) => {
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
        setTimeout(
          () => {
            res.writeHead(answer.statusCode, out);
            res.end(req.method === 'HEAD' ? undefined : body);
            log.push({
              path: req.url,
              method: req.method,
              status: answer.statusCode,
              bytes: req.method === 'HEAD' ? 0 : body.length,
              priority: req.headers.priority ?? null,
              trips: answer.headers['server-timing'] ?? null,
              ms: Date.now() - startedAt
            });
          },
          DELAY_MS + tripsMs(answer.headers['server-timing'])
        );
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
    // The Worker's own trips behind those requests: session lookups in D1 and reads of R2 (decision 0250)
    const trips = { session: 0, r2: 0 };
    for (const r of part)
      for (const entry of String(r.trips ?? '').split(',')) {
        const name = entry.split(';')[0].trim();
        if (name in trips) trips[name]++;
      }
    return { requests: part.length, bytes: part.reduce((s, r) => s + r.bytes, 0), trips, by };
  };
}

/** Bytes in a folder of the phone's profile, and the disk they take in whole blocks */
function diskUse(dir) {
  let bytes = 0;
  let disk = 0;
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        const st = statSync(path);
        bytes += st.size;
        disk += st.blocks * 512;
      }
    }
  };
  try {
    walk(dir);
  } catch {
    /* the browser never made it */
  }
  return { mb: +(bytes / 1e6).toFixed(1), diskMb: +(disk / 1e6).toFixed(1) };
}

/**
 * What Fluent keeps on the phone, by the browser's own stores: the recordings and code the service worker verified
 * (Cache Storage), its small records (IndexedDB) and the browser's HTTP cache, which only ever holds second copies.
 */
function phoneStorage(profile) {
  const at = (...parts) => diskUse(join(profile, 'Default', ...parts));
  return {
    cacheStorage: at('Service Worker', 'CacheStorage'),
    indexedDb: at('IndexedDB'),
    httpCache: at('Cache')
  };
}

/** A phone of its own for each run, with its profile on disk so the storage it keeps can be measured */
async function launchPhone(spki) {
  const profile = mkdtempSync(join(tmpdir(), 'fluent-phone-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    ...chromiumLaunchOptions(),
    ...PHONE,
    args: [`--ignore-certificate-errors-spki-list=${spki}`]
  });
  return { ctx, profile };
}

async function oneRun(spki, log) {
  const take = counter(log);
  const { ctx, profile } = await launchPhone(spki);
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
    await completedLibrary(again).waitFor({ timeout: 1_800_000 });
    const library = { doneMs: Date.now() - t, ...take() };
    await wait(5000); // the browser writes its caches a moment later
    library.usageMb = +((await again.evaluate(() => navigator.storage.estimate())).usage / 1e6).toFixed(1);
    library.phone = phoneStorage(profile);
    return { install, launch, library };
  } finally {
    await ctx.close();
    rmSync(profile, { recursive: true, force: true });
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
const browserVersion = await chromium
  .launch(chromiumLaunchOptions())
  .then(async (b) => [b.version(), await b.close()][0]);
const runs = [];
try {
  for (let i = 0; i < RUNS; i++) runs.push(await oneRun(certificate.spki, log));
} finally {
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
  edge: {
    protocol: 'HTTP/2 over TLS, one connection',
    delayMs: DELAY_MS,
    d1Ms: D1_MS,
    r2Ms: R2_MS,
    compression: 'brotli 4, ETag made weak'
  },
  timings,
  // The first run fills the stand-in Worker's own edge cache, so later runs show a phone that comes after another
  libraryMs: runs.map((r) => r.library?.doneMs ?? null),
  firstRun: runs[0]
};
mkdirSync(join(ROOT, 'build/quality'), { recursive: true });
writeFileSync(join(ROOT, 'build/quality/network.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
