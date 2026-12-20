/**
 * The recordings a release needs: every clip the audio manifests name (Study's and Listen's, their prompts included),
 * once each, under its content-addressed key. Recordings are not in git: `publish.mjs` uploads them to staging from the
 * audio work folder, and production copies them from staging (copy-release.mjs, decision 0081).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clipRefs } from '../../packages/shared/src/catalog.ts';
import { libraryPacks } from '../../packages/shared/src/library-packs.ts';
import { audioFolders } from '../audio/audio-folders.mjs';

/** @returns {{ key: string, sha256: string, bytes: number, path: string }[]} with each clip's place on this computer */
export function releaseClips(root, env = process.env) {
  const audio = audioFolders(root, env);
  const clips = new Map();
  for (const file of [audio.studyManifest, audio.listenManifest]) {
    if (!existsSync(file)) continue;
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    for (const clip of [...(manifest.clips ?? []), ...(manifest.prompts ?? [])]) {
      const key = `audio/${clip.sha256}.mp3`;
      if (!clips.has(key))
        clips.set(key, { key, sha256: clip.sha256, bytes: clip.bytes, path: join(audio.clips, `${clip.sha256}.mp3`) });
    }
  }
  return [...clips.values()];
}

/** The audio index the release built here names: its clips, as phones read them */
export function releaseAudioIndex(root) {
  const release = JSON.parse(readFileSync(join(root, 'build/release/release.json'), 'utf8'));
  const entry = release.objects.find((o) => o.key.startsWith('content/audio-index.'));
  return entry ? JSON.parse(readFileSync(join(root, 'build/release/objects', entry.key), 'utf8')) : null;
}

/** The library packs (decision 0351) of an audio index, as objects to store */
export async function packsOf(index) {
  if (!index?.packs) return [];
  return libraryPacks(clipRefs(index).map(([, sha256, bytes]) => ({ sha256, bytes })));
}

/**
 * The library packs this computer can build from its recordings: { key, sha256, bytes, build() }. A pack with a
 * recording missing here is left out, and phones fetch its recordings one by one.
 */
export async function releasePacks(root, env = process.env) {
  const audio = audioFolders(root, env);
  const objects = [];
  for (const pack of await packsOf(releaseAudioIndex(root))) {
    const files = pack.clips.map((c) => join(audio.clips, `${c.sha256}.mp3`));
    if (!files.every((f) => existsSync(f))) continue;
    const build = () => Buffer.concat(files.map((f) => readFileSync(f)));
    const bytes = build();
    objects.push({
      key: pack.url.slice(1),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.length,
      build
    });
  }
  return objects;
}
