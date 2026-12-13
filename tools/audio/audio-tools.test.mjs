// The audio tools are Python (they run on the owner's Mac); their tests run here so `npm test` and CI keep them
// working. tools/audio/test_audio_tools.py needs no network and no key.
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);

describe('audio tools', () => {
  it.skipIf(!python)(
    'pass their Python tests',
    () => {
      const run = spawnSync(python, ['-m', 'unittest', 'discover', '-s', 'tools/audio', '-p', 'test_*.py'], {
        encoding: 'utf8',
        timeout: 170_000
      });
      expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
    },
    180_000
  );
});
