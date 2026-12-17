import { readFileSync, readdirSync } from 'node:fs';
import { it, expect } from 'vitest';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

it('runs Light against both engines with smoke plus a real file restore', () => {
  const script = JSON.parse(read('package.json')).scripts['test:light'];
  expect(script).not.toContain('--project');
  const filter = new RegExp(script.match(/--grep "([^"]+)"/)[1]);
  for (const file of [
    'first-open',
    'sign-in',
    'study',
    'listen',
    'library',
    'progress',
    'settings',
    'updates',
    'data'
  ]) {
    const source = read('tests/browser/' + file + '.spec.ts');
    const needle = file === 'data' ? 'R207' : '@smoke';
    expect(
      source.split('\n').some((line) => line.includes(needle) && filter.test(line)),
      file
    ).toBe(true);
  }
  expect(filter.test('other test (R2070) suffix')).toBe(false);
  expect(read('.github/workflows/light.yml')).toContain('light: true');
  expect(read('.github/workflows/browser.yml')).toContain('npm run test:light');
});

it('keeps the first failure on new and old phones', () => {
  for (const phase of ['browser', 'upgrade'])
    expect(read('tests/' + phase + '/playwright.config.ts')).toContain('retries: 0');
  expect(read('tools/release/rehearse-upgrade.mjs')).toContain("'--retries=0'");
  for (const file of readdirSync(new URL('../../.github/workflows/', import.meta.url))) {
    expect(read('.github/workflows/' + file)).not.toMatch(/--retries[= ][1-9]/);
  }
});
