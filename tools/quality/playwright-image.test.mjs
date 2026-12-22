// The update rehearsal runs in Playwright's own container, which carries one release's browsers. A Dependabot update of
// @playwright/test left the image behind, and Full found no browser to start (R494). The base releases keep the
// Playwright they were built with, so each runs this commit's release and its browsers for the update (R497).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

it('every Playwright container in the workflows is the release the browser tests use (R494)', () => {
  const wanted = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).devDependencies['@playwright/test'];
  expect(wanted, 'one exact release').toMatch(/^\d+\.\d+\.\d+$/);
  const dir = join(ROOT, '.github/workflows');
  const images = readdirSync(dir).flatMap((file) => {
    const text = readFileSync(join(dir, file), 'utf8');
    return [...text.matchAll(/mcr\.microsoft\.com\/playwright:(\S*(?: [^\n]*\}\})?\S*)/g)].map(([, tag]) => ({
      file,
      text,
      tag
    }));
  });
  expect(images.length).toBeGreaterThan(0);
  // Since 0512 the tag is read from package.json when the workflow runs, so an update of the package moves both
  for (const { file, text, tag } of images) {
    expect(tag, file).toBe('v${{ needs.bases.outputs.playwright }}-noble');
    expect(text, file).toContain('playwright: ${{ steps.read.outputs.playwright }}');
    expect(text, file).toContain(`echo "playwright=$(jq -r '.devDependencies["@playwright/test"]' package.json)"`);
  }
});

it('a base release runs the Playwright release of this commit, so one browser build sets the phone up and updates it (R497)', () => {
  const script = readFileSync(join(ROOT, 'tools/release/rehearse-upgrade.mjs'), 'utf8');
  const packages = script.indexOf("run(base, 'npm', ['ci'");
  const runner = script.search(/cpSync\(join\(ROOT, 'node_modules', name\), join\(base, 'node_modules', name\)/);
  const journey = script.search(/run\(base, 'npx', \[\s*'playwright',\s*'test'/);
  expect(packages).toBeGreaterThan(-1);
  expect(runner).toBeGreaterThan(packages);
  expect(journey).toBeGreaterThan(runner);
  expect(script).toMatch(/PLAYWRIGHT_PACKAGES = \['@playwright\/test', 'playwright', 'playwright-core'\]/);
  // A second browser build would bring back a profile that crosses WebKit releases
  expect(script).not.toMatch(/'playwright', 'install'/);
});
