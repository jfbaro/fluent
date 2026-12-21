// The audio tools are Python (they run on the owner's Mac); their tests run here so `npm test` and CI keep them
// working. tools/audio/test_audio_tools.py needs no network and no key.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);

/** Runs Python tests of tools/audio (all of them, or the named ones) and passes when they pass */
function unittest(...names) {
  const args = names.length ? names : ['discover', '-s', '.', '-p', 'test_*.py'];
  const run = spawnSync(python, ['-m', 'unittest', ...args], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    encoding: 'utf8',
    timeout: 170_000
  });
  expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
}

describe('audio tools', () => {
  it.skipIf(!python)('pass their Python tests', () => unittest(), 180_000);

  // Bugs fixed in the tools keep their own named test, so the regression register and npm run test:regressions
  // find them as they find the app's
  it.skipIf(!python)('count a Spanish number written as one word, or a French one with "et", as its digits (R39)', () =>
    unittest('test_audio_tools.CheckTest.test_numbers_written_as_one_word_or_with_et_compare_as_digits_r39')
  );
  it.skipIf(!python)('pass "chute" when the transcript writes "shoot", which sounds the same (R95)', () =>
    unittest('test_audio_tools.CheckTest.test_an_english_word_heard_as_another_that_sounds_the_same_passes_r95')
  );
  it.skipIf(!python)('have Portuguese lines say "EUA" in full, as "Estados Unidos" (R40)', () =>
    unittest('test_audio_tools.SpokenLinesTest.test_abbreviations_a_voice_misreads_are_said_in_full_r40')
  );
  it.skipIf(!python)('have Portuguese lines spell "4PL" and keep the "a" of "apetite a risco" (R498)', () =>
    unittest('test_audio_tools.SpokenLinesTest.test_portuguese_lines_spell_4pl_and_keep_the_a_of_apetite_a_risco_r498')
  );
  it.skipIf(!python)('plan a clip recorded again as recorded, as generate does (R50)', () =>
    unittest('test_audio_tools.RecordingRunTest.test_plan_counts_a_clip_recorded_again_as_recorded_r50')
  );
  it.skipIf(!python || spawnSync('ffmpeg', ['-version']).status !== 0)(
    'leave a clip that says old words, and those of retired cards, out of the manifests (R84)',
    () =>
      unittest(
        'test_audio_tools.RecordingRunTest.test_master_leaves_out_clips_that_say_old_words_and_those_of_retired_cards_r84'
      )
  );
});
