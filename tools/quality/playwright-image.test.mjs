// The update rehearsal runs in Playwright's own container, which carries one release's browsers. A Dependabot update of
// @playwright/test leaves the image behind, and Full then finds no browser to start (R494).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

it('every Playwright container in the workflows is the release the browser tests use (R494)', () => {
  const wanted = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).devDependencies['@playwright/test'];
  const dir = join(ROOT, '.github/workflows');
  const images = readdirSync(dir).flatMap((file) =>
    [...readFileSync(join(dir, file), 'utf8').matchAll(/mcr\.microsoft\.com\/playwright:v([\d.]+)/g)].map(
      ([, version]) => `${file} ${version}`
    )
  );
  expect(images.length).toBeGreaterThan(0);
  expect(images.filter((image) => !image.endsWith(' ' + wanted))).toEqual([]);
});
