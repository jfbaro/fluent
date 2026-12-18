import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, statfsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { build } from 'esbuild';
import { utcDay } from '@fluent/shared/time';
import { emptyDay, addTiming, ratingsIn, sanitizeDay } from '@fluent/shared/usage';
import { PROGRESS_FORMAT } from '@fluent/shared/progress-sync';
import { seed } from '../support/cost-worker.mjs';
import { releaseClips } from '../../release/clips.mjs';
import { fixtureEnv } from '../../audio/audio-folders.mjs';

const require = createRequire(import.meta.url);
const workerRequire = createRequire(new URL('../../../worker/package.json', import.meta.url));
const { Miniflare, convertV4MiniflareOptions } = createRequire(workerRequire.resolve('wrangler'))('miniflare');
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const secret = () => randomBytes(32).toString('hex');

// Keep identifiers and error details out of both the fixture and the result.
export function studyDays(text) {
  let rows;
  try {
    rows = JSON.parse(text);
  } catch {
    throw Error('Invalid usage export');
  }
  if (!Array.isArray(rows)) throw Error('Expected an Admin usage export');
  const days = [];
  for (const row of rows) {
    const counters = sanitizeDay(row?.data)?.counters;
    if (!counters) continue;
    const launches = (counters['launch.count'] ?? 0) - (counters['launch.offline'] ?? 0);
    const ratings = ratingsIn(counters);
    if (launches > 0 && ratings > 0) days.push({ launches: Math.min(launches, 10), ratings: Math.min(ratings, 100) });
  }
  if (!days.length) throw Error('No online study days in usage export');
  return days.sort((a, b) => a.launches - b.launches || a.ratings - b.ratings);
}

// Cumulative child CPU, once per interval. Never add overlapping request times.
function cpuMs() {
  const rows = execFileSync('ps', ['-axo', 'ppid=,time=,comm='], { encoding: 'utf8' }).trim().split('\n');
  const matches = rows
    .map((row) => row.trim().split(/\s+/, 2))
    .filter(([parent], i) => Number(parent) === process.pid && /\bworkerd$/.test(rows[i]));
  if (matches.length !== 1) throw Error('Expected one local workerd process');
  return matches[0][1].split(':').reduce((s, t) => 60 * s + Number(t), 0) * 1000;
}

async function runK6(dir, signal) {
  const child = spawn(
    'k6',
    [
      'run',
      '--quiet',
      '--no-usage-report',
      '--address=',
      '-e',
      'FIXTURE=' + join(dir, 'fixture.json'),
      '-e',
      'SESSIONS=' + join(dir, 'sessions'),
      path('./scenario.js')
    ],
    {
      env: { PATH: process.env.PATH, HOME: dir },
      stdio: ['ignore', 'pipe', 'inherit'],
      signal
    }
  );
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  const [code] = await once(child, 'close');
  if (code !== 0) throw Error('k6 did not finish (' + code + ')');
  return JSON.parse(output);
}

// Add a short ID3 padding tag to give each test recording its own digest.
async function recordings(bucket, signal) {
  const tones = releaseClips(process.cwd(), fixtureEnv(process.cwd())).map((f) => readFileSync(f.path));
  // One key per catalog clip. ID3v2 uses seven bits per size byte.
  const total = require('../../../content/audio/audio-manifest.json').clips.length;
  const paths = [];
  for (let i = 0; i < total; i++) {
    signal.throwIfAborted();
    const bytes = 16384 + i;
    const data = Buffer.concat([
      Buffer.from([73, 68, 51, 4, 0, 0, 0, bytes >> 14, (bytes >> 7) & 127, bytes & 127]),
      Buffer.alloc(bytes),
      tones[i % tones.length]
    ]);
    const sha256 = createHash('sha256').update(data).digest('hex');
    const key = 'audio/' + sha256 + '.mp3';
    await bucket.put(key, data, { customMetadata: { sha256 } });
    paths.push('/' + key);
  }
  return paths;
}

async function exercise(local, dir, learners, run, signal, sample) {
  const { origin, port } = await local.ready;
  const { DB, OBJECTS } = await local.getBindings();
  await seed({ DB, OBJECTS }, learners);
  console.log('Preparing local test recordings');
  const clips = await recordings(OBJECTS, signal);
  async function call(path, body) {
    const result = await local.dispatchFetch(origin + path, {
      headers: { 'X-Run': run },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
    });
    if (!result.ok) throw Error('Local Worker returned ' + result.status + ' on ' + path);
    return result;
  }
  const html = await call('/');
  const etag = html.headers.get('etag');
  await html.text();
  console.log('Preparing ' + learners + ' local accounts');
  for (let first = 1; first <= learners; first += 25) {
    signal.throwIfAborted();
    if (first > 1 && (first - 1) % 10000 === 0) console.log('Prepared ' + (first - 1) + ' accounts');
    const sessions = await (await call('/prepare', { first, last: Math.min(first + 24, learners) })).json();
    appendFileSync(join(dir, 'sessions'), sessions.join('\n') + '\n', { mode: 0o600 });
  }
  const day = utcDay();
  const usage = emptyDay(day);
  addTiming(usage, 'launchMs', 220);
  addTiming(usage, 'saveMs', 5);
  usage.context = {
    offlineReady: true,
    appearance: 'auto',
    viewport: 390,
    interfaceLanguage: 'en',
    newPerDay: 10,
    theme: 'day',
    speed: 1
  };
  usage.counters = {
    'display.hz60': 1,
    'frames.nav.measured': 2,
    'frames.nav.total': 24,
    'frames.swipe.measured': 1,
    'frames.swipe.total': 12
  };
  writeFileSync(
    join(dir, 'fixture.json'),
    JSON.stringify({
      port: Number(port),
      run,
      etag,
      clips,
      learners,
      sample,
      day,
      format: PROGRESS_FORMAT,
      usage
    })
  );
  console.log('Running k6 on loopback');
  const start = cpuMs();
  const metrics = await runK6(dir, signal);
  const cpu = Math.round(cpuMs() - start);
  const counts = await (await call('/counts')).json();
  const uploads = await DB.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM usage_days').first('n');
  return { metrics, counts, cpu, uploads, clipKeys: clips.length };
}

export async function withEnvironment(learners, signal, sample) {
  const disk = statfsSync(tmpdir());
  if (disk.bavail * disk.bsize < 2e9 + learners * 100000)
    throw Error('Too little temporary disk space for this population');
  const bundle = await build({ entryPoints: [path('./worker.mjs')], bundle: true, format: 'esm', write: false });
  const run = secret();
  const dir = mkdtempSync(join(tmpdir(), 'fluent-load-'));
  let local;
  try {
    local = new Miniflare(
      convertV4MiniflareOptions({
        host: '127.0.0.1',
        port: 0,
        cf: false,
        resourcePersistencePath: join(dir, 'state'),
        unsafeRegisterWorker: false,
        compatibilityDate: require('../support/cost-worker.json').compatibility_date,
        script: bundle.outputFiles[0].text,
        modules: true,
        bindings: {
          OTP_DELIVERY: 'admin-relay',
          OTP_PEPPER: secret(),
          SESSION_PEPPER: secret(),
          RUN: run,
          SW: readFileSync('build/worker-assets/sw.js', 'utf8')
        },
        d1Databases: ['DB'],
        r2Buckets: ['OBJECTS'],
        durableObjects: { LEARNERS: { className: 'MeasuredStore', useSQLite: true } },
        outboundService: () => new Response(null, { status: 403 })
      })
    );
    return await exercise(local, dir, learners, run, signal, sample);
  } finally {
    try {
      await local?.dispose();
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }
}
