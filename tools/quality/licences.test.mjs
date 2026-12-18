import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { inspectLicences } from './licences.mjs';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const axe = lock.packages['node_modules/axe-core'];
function changed(changes) {
  return inspectLicences({
    ...lock,
    packages: { '': lock.packages[''], 'node_modules/axe-core': { ...axe, ...changes } }
  })[0].use;
}
it('checks transitive and optional platform packages, including tools outside this OS', () => {
  const rows = inspectLicences(lock);
  expect(rows.filter((r) => r.use === 'blocked')).toEqual([]);
  expect(rows.some((r) => r.path.endsWith('sharp-win32-x64') && r.use === 'tool only')).toBe(true);
  expect(rows.some((r) => r.path.split('node_modules/').length > 2)).toBe(true);
});
it.each([{ dev: false }, { integrity: 'changed' }, { version: 'unreviewed' }, { license: 'MIT' }])(
  'requires a new tool review for %o',
  (change) => {
    expect(changed(change)).toBe('blocked');
  }
);
it.each([undefined, 'UNLICENSED', 'CC-BY-NC-4.0', 'MIT AND Unknown', 'LGPL-3.0-or-later', 'MPL-2.0'])(
  'refuses unapproved terms %s even for an optional tool',
  (license) => {
    const rows = inspectLicences({
      ...lock,
      packages: { '': lock.packages[''], 'node_modules/unreviewed': { ...axe, optional: true, license } }
    });
    expect(rows[0].use).toBe('blocked');
  }
);
