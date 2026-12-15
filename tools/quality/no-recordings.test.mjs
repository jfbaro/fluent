// The recordings are server data, not part of the open-source app (decision 0146): they live on the owner's Mac, in
// the archive and in R2, never in Git. A clip committed by mistake would be public for good, because Git history
// keeps it even after a later commit deletes it. This lists every sound file Git tracks and allows only the two kinds
// the app and its tests need: the welcome card's clip, bundled so the first card speaks offline, and the synthetic
// tones the browser tests publish (tools/audio/fixture-recordings.mjs).
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));

const SOUND = /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|aif|aiff|caf|wma)$/i;
/** The welcome clip is 15 KB and a test tone under 8 KB; a card's real clip is 20 to 40 KB */
const MAX_BYTES = 16 * 1024;
const ALLOWED = [/^apps\/learner\/src\/assets\/welcome\.mp3$/, /^tests\/fixtures\/audio\/app\/[0-9a-f]{64}\.mp3$/];

/** Every file Git tracks, or null outside a Git checkout */
function trackedFiles() {
  const run = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  return run.status === 0 ? run.stdout.split('\0').filter(Boolean) : null;
}

describe('Recordings', () => {
  const files = trackedFiles();

  it.skipIf(!files)('stay out of Git, but for the welcome clip and the test tones', () => {
    const recordings = files.filter((path) => SOUND.test(path) && !ALLOWED.some((allowed) => allowed.test(path)));
    expect(recordings, 'Recordings belong in the audio folder on the Mac and in the archive (decision 0146)').toEqual(
      []
    );
  });

  it.skipIf(!files)('allow only small files, so a real recording cannot pass as a test tone', () => {
    const allowed = files.filter((path) => ALLOWED.some((pattern) => pattern.test(path)));
    expect(allowed.length).toBeGreaterThan(0);
    for (const path of allowed) expect(statSync(join(root, path)).size, path).toBeLessThanOrEqual(MAX_BYTES);
  });
});
