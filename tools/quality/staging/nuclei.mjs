/**
 * Feeds Nuclei the cache policies captured from staging and reads its findings back for the Full report
 * (decision 0205).
 */
import { basename, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

// Only the API cache directives. One line per file because file matchers can inspect individual lines.
const accounts = new Map([
  ['learner-me.txt', 'https://learner.invalid/api/v1/me'],
  ['admin-me.txt', 'https://admin.invalid/api/v1/me'],
  ['admin-overview.txt', 'https://admin.invalid/api/v1/admin/overview']
]);
const controls = new Map([
  ['missing.txt', ''],
  ['protected.txt', 'private, no-store']
]);

export function writeCachePolicies(dir, archive) {
  mkdirSync(dir);
  const write = (name, value) => writeFileSync(join(dir, name), 'cache-control: ' + value + '\n');
  for (const [name, url] of accounts) {
    const entry = archive.log.entries.find((item) => item.request.url === url);
    write(name, entry.response.headers.find((header) => header.name === 'cache-control')?.value ?? '');
  }
  for (const [name, value] of controls) write(name, value);
}

export function nucleiFindings(text) {
  const findings = { learner: [], admin: [] };
  const expected = new Set([...accounts.keys(), ...controls.keys()]);
  const checked = new Set(),
    missing = new Map();
  for (const line of text.trim().split('\n')) {
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      throw Error('Unreadable Nuclei report.');
    }
    const name = basename(item['matched-at']);
    const rule = item['template-id'];
    if (item.type !== 'file' || item['matcher-status'] !== true || !expected.has(name))
      throw Error('Unexpected Nuclei result.');
    if (rule === 'fluent-account-response' && item.info.severity === 'info') {
      if (checked.has(name)) throw Error('Duplicate Nuclei evidence.');
      checked.add(name);
    } else if (rule === 'fluent-no-store' && ['high', 'critical'].includes(item.info.severity)) {
      if (missing.has(name)) throw Error('Duplicate Nuclei finding.');
      missing.set(name, item.info.severity === 'critical' ? 4 : 3);
    } else throw Error('Unclassified Nuclei finding.');
  }
  if (checked.size !== expected.size || !missing.has('missing.txt') || missing.has('protected.txt'))
    throw Error('Nuclei did not verify all responses and controls.');
  for (const [name, url] of accounts) {
    if (!missing.has(name)) continue;
    const role = new URL(url).hostname.split('.')[0];
    findings[role].push({ rule: 'fluent-no-store · ' + basename(url), risk: missing.get(name) });
  }
  return findings;
}
