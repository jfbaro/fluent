/**
 * The recordings a release needs: every clip the audio manifests name (Study's and Listen's, their prompts included),
 * once each, under its content-addressed key. Recordings are not in git: `publish.mjs` uploads them to staging from the
 * audio work folder, and production copies them from staging (copy-release.mjs, decision 0081).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
