#!/usr/bin/env node
/**
 * Publishes the assembled release to a Fluent Worker (spec section 8):
 *   1. ask which immutable objects are missing (never overwrite: conflicting bytes abort),
 *   2. upload only the missing objects (code, content, audio clips),
 *   3. commit the new publication generation, which the Worker verifies before switching,
 *   4. fetch the public entry point and confirm the generation and manifest.
 *
 * Usage: node tools/release/publish.mjs [--staging | --url https://fluent.<subdomain>.workers.dev] [--note "text"]
 * Without --url it publishes to the site's own address (production, or staging with --staging). The publish
 * token comes from FLUENT_PUBLISH_TOKEN or the site's token file in .fluent/.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { audioFolders } from '../audio/audio-folders.mjs';
import { CHECK_BATCH, inBatches } from './batches.mjs';
import { siteOf } from './sites.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    note: { type: 'string' },
    'dry-run': { type: 'boolean' },
    staging: { type: 'boolean' },
    // Local Worker only (npm run dev): publish without the clips this computer lacks
    'allow-missing-clips': { type: 'boolean' }
  }
});
let missingClips = 0;
const site = siteOf(values);
const deploymentFile = site.deploymentFile(root);
const deployment = existsSync(deploymentFile) ? JSON.parse(readFileSync(deploymentFile, 'utf8')) : {};
const base = (values.url ?? deployment.url ?? '').replace(/\/$/, '');
if (!base) throw new Error(`Pass --url or set up ${site.name} first (npm run setup:cloudflare).`);
const tokenFile = site.tokenFile(root);
const token = process.env.FLUENT_PUBLISH_TOKEN ?? (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
if (token.length < 32) throw new Error(`Missing publish token (${tokenFile}).`);

const release = JSON.parse(readFileSync(join(root, 'build/release/release.json'), 'utf8'));
const objects = release.objects.map((o) => ({ ...o, path: join(root, 'build/release/objects', o.key) }));

// Audio clips named by the audio manifests (Study's and Listen's) are uploaded from the audio work folder.
const audio = audioFolders(root);
const clipKeys = new Set();
for (const file of [audio.studyManifest, audio.listenManifest]) {
  if (!existsSync(file)) continue;
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  for (const clip of [...(manifest.clips ?? []), ...(manifest.prompts ?? [])]) {
    const key = `audio/${clip.sha256}.mp3`;
    if (clipKeys.has(key)) continue;
    clipKeys.add(key);
    const path = join(audio.clips, `${clip.sha256}.mp3`);
    if (existsSync(path)) objects.push({ key, sha256: clip.sha256, bytes: clip.bytes, path });
    else if (values['allow-missing-clips']) missingClips++;
    else throw new Error(`audio clip missing locally: ${path}`);
  }
}
if (missingClips)
  console.log(`publish: ${missingClips} audio clips are not on this computer; phones use the device voice for them`);

const auth = { Authorization: `Bearer ${token}` };
async function call(path, init = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${base}${path}`, { ...init, headers: { ...auth, ...(init.headers ?? {}) } });
    if (res.ok) return res.json();
    const text = await res.text();
    if (attempt < 4 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${res.status} ${text}`);
  }
}

const missing = new Set();
for (const chunk of inBatches(objects, CHECK_BATCH)) {
  const res = await call('/api/v1/publish/missing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ objects: chunk.map(({ key, sha256 }) => ({ key, sha256 })) })
  });
  if (res.conflicts.length)
    throw new Error(`Refusing to publish: different bytes already stored under ${res.conflicts.join(', ')}`);
  for (const k of res.missing) missing.add(k);
}
const todo = objects.filter((o) => missing.has(o.key));
const bytes = todo.reduce((n, o) => n + o.bytes, 0);
console.log(
  `release ${release.releaseId}: ${objects.length} objects, ${todo.length} to upload (${(bytes / 1e6).toFixed(2)} MB)`
);
if (values['dry-run']) process.exit(0);

let done = 0;
const queue = [...todo];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let o = queue.shift(); o; o = queue.shift()) {
      const body = readFileSync(o.path);
      if (createHash('sha256').update(body).digest('hex') !== o.sha256) throw new Error(`local file changed: ${o.key}`);
      await call(`/api/v1/publish/objects/${o.key}`, {
        method: 'PUT',
        headers: { 'X-Content-SHA256': o.sha256, 'Content-Type': 'application/octet-stream' },
        body
      });
      done++;
      if (done % 50 === 0 || done === todo.length) console.log(`  uploaded ${done}/${todo.length}`);
    }
  })
);

const status = await call('/api/v1/publish/status');
const result = await call('/api/v1/publish/commit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    htmlKey: release.htmlKey,
    manifestKey: release.manifestKey,
    expectedGeneration: status.generation,
    note: values.note ?? null
  })
});
console.log(
  result.unchanged
    ? `unchanged: generation ${result.generation} already serves this release`
    : `published generation ${result.generation} (release ${result.releaseId})`
);

const check = await fetch(`${base}/`, { headers: { Accept: 'text/html' }, cache: 'no-store' });
const html = await check.text();
const gen = check.headers.get('X-Fluent-Publication');
if (check.status !== 200 || gen !== String(result.generation) || !html.includes(release.manifestKey)) {
  throw new Error(`verification failed: status ${check.status}, generation ${gen}`);
}
console.log(`verified ${base}/ serves generation ${gen}`);
