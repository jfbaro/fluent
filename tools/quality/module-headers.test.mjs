// Rule 63 (decision 0422): a source file opens with one or two sentences on its job. This reads every module of the apps, the Worker,
// the shared package and the tools (tests aside) and lists each one whose first lines are not a comment. In a Svelte
// file the comment opens the first <script>, or the file is a comment itself.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const SOURCE = /^(apps|worker|packages|tools)\/.*\.(ts|svelte|mjs|js)$/;
const SKIPPED = /\.(test|spec)\.(ts|mjs)$|\.d\.ts$|(vite|svelte|vitest|playwright)\.config\.|\/(dist|build|public)\//;
const COMMENT = /^\s*(\/\*\*?|\/\/|<!--)/;

/** The first line that says something: after a shebang, and inside the first <script> of a component */
function opening(path, text) {
  const lines = text.split('\n').filter((line) => line.trim() && !line.startsWith('#!'));
  if (path.endsWith('.svelte') && /^<script\b/.test(lines[0] ?? '')) return lines[1] ?? '';
  return lines[0] ?? '';
}

describe('every module says what it is for (rule 63)', () => {
  it('opens each source file with a comment', () => {
    const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
    const silent = files
      .filter((path) => SOURCE.test(path) && !SKIPPED.test(path))
      .filter((path) => !COMMENT.test(opening(path, readFileSync(`${ROOT}/${path}`, 'utf8'))));
    expect(silent).toEqual([]);
  });
});
