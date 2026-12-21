// The update rehearsal runs in Playwright's own container, which carries one release's browsers. A Dependabot update of
// @playwright/test leaves the image behind, and Full then finds no browser to start (R494). The base releases keep the
// Playwright they were built with, so each installs its own browser build (R497).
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

it('a base release installs the browser of its own Playwright release before it starts one (R497)', () => {
  const script = readFileSync(join(ROOT, 'tools/release/rehearse-upgrade.mjs'), 'utf8');
  const packages = script.indexOf("run(base, 'npm', ['ci'");
  const browser = script.search(/run\(base, 'npx', \['playwright', 'install', /);
  const journey = script.search(/run\(base, 'npx', \[\s*'playwright',\s*'test'/);
  expect(packages).toBeGreaterThan(-1);
  expect(browser).toBeGreaterThan(packages);
  expect(journey).toBeGreaterThan(browser);
  // Installing a browser removes those no known release uses, which would take this commit's from the container
  expect(script).toMatch(/PLAYWRIGHT_SKIP_BROWSER_GC: '1'/);
});
