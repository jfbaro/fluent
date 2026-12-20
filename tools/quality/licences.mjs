/**
 * Checks that every dependency's licence is on the allowed list (decision 0202) and writes the licence report.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const terms = new Set([
  '0BSD',
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'MIT OR Apache-2.0',
  '(MIT OR CC0-1.0)'
]);
const tools = JSON.parse(readFileSync(new URL('./reviewed-tools.json', import.meta.url), 'utf8'));

export function inspectLicences(lock) {
  if (lock?.lockfileVersion !== 3 || !lock.packages?.['']) throw new Error('Expected the complete v3 npm lockfile');
  const workspaces = lock.packages[''].workspaces;
  const rows = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || workspaces.includes(path)) continue;
    if (
      entry.link &&
      workspaces.includes(entry.resolved) &&
      path === 'node_modules/' + lock.packages[entry.resolved]?.name
    )
      continue;
    const name = path.split('node_modules/').at(-1);
    const { version, license, integrity, resolved } = entry;
    const reviewed = Object.hasOwn(tools, name) && tools[name];
    let use = 'blocked';
    if (!entry.link && version && integrity && resolved?.startsWith('https://registry.npmjs.org/') && !entry.inBundle) {
      if (reviewed) {
        if (
          entry.dev === true &&
          !entry.devOptional &&
          reviewed.version === version &&
          reviewed.license === license &&
          reviewed.integrity === integrity
        )
          use = 'tool only';
      } else if (terms.has(license)) use = 'allowed';
    }
    rows.push({ path, version, license: license ?? 'unknown', use });
  }
  if (!rows.length) throw new Error('Empty dependency list');
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = inspectLicences(JSON.parse(readFileSync('package-lock.json', 'utf8')));
  mkdirSync('build/quality', { recursive: true });
  writeFileSync('build/quality/licences.json', JSON.stringify(rows, null, 2) + '\n');
  const blocked = rows.filter((row) => row.use === 'blocked');
  console.log(
    rows.length,
    'entries checked,',
    rows.filter((row) => row.use === 'tool only').length,
    'tool only,',
    blocked.length,
    'blocked'
  );
  if (blocked.length) {
    console.table(blocked);
    process.exitCode = 1;
  }
}
