#!/usr/bin/env node
/**
 * Publishes the release built on this computer to a Fluent Worker (spec section 8):
 *   1. ask which immutable objects are missing (never overwrite: conflicting bytes abort),
 *   2. upload only the missing objects (code, content, audio clips),
 *   3. commit the new publication generation, which the Worker verifies before switching,
 *   4. fetch the public entry point until it serves that generation and manifest (every instance within seconds).
 *
 * Usage: node tools/release/publish.mjs [--staging | --url https://fluent.<subdomain>.workers.dev] [--note "text"]
 * Without --url it publishes to the site's own address (staging with --staging). The publish token comes from
 * FLUENT_PUBLISH_TOKEN or the site's token file in .fluent/. Production does not take a build: it copies the release
 * staging serves (copy-release.mjs, decision 0081).
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { releaseClips } from './clips.mjs';
import { publisher } from './publisher.mjs';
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
const site = siteOf(values);
const deploymentFile = site.deploymentFile(root);
const deployment = existsSync(deploymentFile) ? JSON.parse(readFileSync(deploymentFile, 'utf8')) : {};
const base = values.url ?? deployment.url ?? '';
if (!base) throw new Error(`Pass --url or set up ${site.name} first (npm run setup:cloudflare).`);
const tokenFile = site.tokenFile(root);
const token = process.env.FLUENT_PUBLISH_TOKEN ?? (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
const target = publisher(base, token);

const release = JSON.parse(readFileSync(join(root, 'build/release/release.json'), 'utf8'));
const objects = release.objects.map((o) => ({ ...o, path: join(root, 'build/release/objects', o.key) }));

// Audio clips named by the audio manifests (Study's and Listen's) are uploaded from the audio work folder.
let missingClips = 0;
for (const clip of releaseClips(root)) {
  if (existsSync(clip.path)) objects.push(clip);
  else if (values['allow-missing-clips']) missingClips++;
  else throw new Error(`audio clip missing locally: ${clip.path}`);
}
if (missingClips)
  console.log(`publish: ${missingClips} audio clips are not on this computer; phones use the device voice for them`);

const missing = await target.missing(objects);
const todo = objects.filter((o) => missing.has(o.key));
const bytes = todo.reduce((n, o) => n + o.bytes, 0);
console.log(
  `release ${release.releaseId}: ${objects.length} objects, ${todo.length} to upload (${(bytes / 1e6).toFixed(2)} MB)`
);
if (values['dry-run']) process.exit(0);

await target.upload(todo, (o) => readFileSync(o.path), console.log);

const status = await target.status();
const result = await target.commit({
  htmlKey: release.htmlKey,
  manifestKey: release.manifestKey,
  expectedGeneration: status.generation,
  note: values.note ?? null
});
console.log(
  result.unchanged
    ? `unchanged: generation ${result.generation} already serves this release`
    : `published generation ${result.generation} (release ${result.releaseId})`
);

const gen = await target.serves(result.generation, release.manifestKey);
console.log(`verified ${target.base}/ serves generation ${gen}`);
