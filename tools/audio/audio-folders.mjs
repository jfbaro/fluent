/**
 * Where recorded audio lives on the machine that builds and publishes a release.
 *
 * FLUENT_AUDIO_DIR is the audio work folder of tools/audio/generate_audio.py (decision 0043); its app/ folder holds
 * the mastered clips, each named by the SHA-256 of its bytes. FLUENT_AUDIO_MANIFESTS is the folder holding
 * audio-manifest.json (Study) and listen-manifest.json (Listen); it defaults to content/audio. The browser tests point
 * both at the fixture recordings in tests/fixtures/audio (tools/audio/fixture-recordings.mjs).
 */
import { join, resolve } from 'node:path';

export function audioFolders(root, env = process.env) {
  const work = env.FLUENT_AUDIO_DIR ? resolve(env.FLUENT_AUDIO_DIR) : join(root, 'audio');
  const manifests = env.FLUENT_AUDIO_MANIFESTS ? resolve(env.FLUENT_AUDIO_MANIFESTS) : join(root, 'content/audio');
  return {
    clips: join(work, 'app'),
    studyManifest: join(manifests, 'audio-manifest.json'),
    listenManifest: join(manifests, 'listen-manifest.json')
  };
}

/** The fixture recordings the browser tests publish instead of real ones */
export function fixtureEnv(root) {
  const dir = join(root, 'tests/fixtures/audio');
  return { FLUENT_AUDIO_DIR: dir, FLUENT_AUDIO_MANIFESTS: dir };
}
