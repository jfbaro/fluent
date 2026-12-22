// The tests that do not run in one browser. A skip hides a promise from half the phones, so it says why and when that was last true.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../local-files.mjs';

/** The only accepted skip: a thing WebKit cannot do in a test, with the reason and the day someone last checked it */
const ACCEPTED = /^test\.skip\(browserName !== 'chromium', '([^']+) \(checked (\d{4}-\d{2}-\d{2})\)'\)/;

/** Every skip, fixme or focused test in one file: where it is and, when it is written as asked, its reason and date */
export function skipsIn(path, text) {
  return [...text.matchAll(/\b(?:test|it|describe)(?:\.describe)?\.(?:skip|fixme|only)\b/g)].map(({ index }) => {
    const [, reason, checked] = text.slice(index).match(ACCEPTED) ?? [];
    return { at: `${path}:${text.slice(0, index).split('\n').length}`, reason, checked };
  });
}

/** The skips of every browser test */
export function browserSkips() {
  return ['tests/browser', 'tests/upgrade'].flatMap((folder) =>
    readdirSync(join(ROOT, folder))
      .filter((file) => file.endsWith('.ts'))
      .flatMap((file) => skipsIn(`${folder}/${file}`, readFileSync(join(ROOT, folder, file), 'utf8')))
  );
}
