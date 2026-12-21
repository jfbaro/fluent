#!/usr/bin/env node
/**
 * Publishes the release built on this computer to a Fluent Worker (spec section 8):
 *   1. ask which immutable objects are missing (never overwrite: conflicting bytes abort),
 *   2. upload only the missing objects (code, content, audio clips and the library packs built from them),
 *   3. commit the new publication generation, which the Worker verifies before switching,
 *   4. fetch the public entry point until it serves that generation and manifest (every instance within seconds).
 *
 * The command line is only for a local Worker. Remote builds come through deploy or setup after Full.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { releaseClips, releasePacks } from './clips.mjs';
import { localWorkerUrl } from './local-worker.mjs';
import { publisher } from './publisher.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      note: { type: 'string' },
      'dry-run': { type: 'boolean' },
      'allow-missing-clips': { type: 'boolean' }
    }
  });
  const target = publisher(localWorkerUrl(values.url).origin, process.env.FLUENT_PUBLISH_TOKEN ?? '', {
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' })
  });
  await publishBuild(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), target, values.note, {
    dryRun: values['dry-run'],
    allowMissingClips: values['allow-missing-clips']
  });
}

export async function publishBuild(root, target, note, { dryRun = false, allowMissingClips = false } = {}) {
  const release = JSON.parse(readFileSync(join(root, 'build/release/release.json'), 'utf8'));
  const objects = release.objects.map((o) => ({ ...o, path: join(root, 'build/release/objects', o.key) }));

  // Audio clips named by the audio manifests (Study's and Listen's) are uploaded from the audio work folder.
  let missingClips = 0;
  for (const clip of releaseClips(root)) {
    if (existsSync(clip.path)) objects.push(clip);
    else if (allowMissingClips) missingClips++;
    else throw new Error(`audio clip missing locally: ${clip.path}`);
  }
  if (missingClips)
    console.log(`publish: ${missingClips} audio clips are not on this computer; phones use the device voice for them`);
  // The library in packs (decision 0351): built from the same recordings, so they need no other source.
  objects.push(...(await releasePacks(root)));

  const missing = await target.missing(objects);
  const todo = objects.filter((o) => missing.has(o.key));
  const bytes = todo.reduce((n, o) => n + o.bytes, 0);
  console.log(
    `release ${release.releaseId}: ${objects.length} objects, ${todo.length} to upload (${(bytes / 1e6).toFixed(2)} MB)`
  );
  if (dryRun) return;

  await target.upload(todo, (o) => (o.build ? o.build() : readFileSync(o.path)), console.log);

  // Private source maps (decision 0484): a map is asked for by name only and the first one kept, because a comment
  // changed in the source changes the map but not the script it maps.
  const maps = release.maps ?? [];
  const lacking = await target.missing(maps.map(({ key }) => ({ key, sha256: null })));
  const mapsToSend = maps.filter((m) => lacking.has(m.key));
  await target.upload(mapsToSend, (m) => readFileSync(join(root, 'build/release', m.key)));
  if (maps.length) console.log(`source maps: ${maps.length}, ${mapsToSend.length} uploaded`);

  const status = await target.status();
  const result = await target.commit({
    htmlKey: release.htmlKey,
    manifestKey: release.manifestKey,
    expectedGeneration: status.generation,
    note: note ?? null
  });
  console.log(
    result.unchanged
      ? `unchanged: generation ${result.generation} already serves this release`
      : `published generation ${result.generation} (release ${result.releaseId})`
  );

  const gen = await target.serves(result.generation, release.manifestKey);
  console.log(`verified ${target.base}/ serves generation ${gen}`);
  return {
    generation: result.generation,
    releaseId: release.releaseId,
    manifestKey: release.manifestKey,
    manifestSha: release.manifestSha
  };
}
