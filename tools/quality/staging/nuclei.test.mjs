import { it, expect } from 'vitest';
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nucleiFindings, writeCachePolicies } from './nuclei.mjs';
import { publish } from './report.mjs';

const files = ['admin-me.txt', 'admin-overview.txt', 'learner-me.txt', 'missing.txt', 'protected.txt'];
const match = (file, severity = 'info') =>
  JSON.stringify({
    'template-id': severity === 'info' ? 'fluent-account-response' : 'fluent-no-store',
    'matcher-status': true,
    type: 'file',
    'matched-at': '/private/' + file,
    info: { severity }
  });
const clean = [...files.map((file) => match(file)), match('missing.txt', 'high')];

it('requires evidence for every API response and both control files', () => {
  expect(nucleiFindings(clean.join('\n'))).toEqual({ learner: [], admin: [] });
  for (const omit of clean) expect(() => nucleiFindings(clean.filter((row) => row !== omit).join('\n'))).toThrow();
  for (const extra of [
    'invalid',
    clean[0],
    match('elsewhere.txt'),
    match('admin-me.txt', 'unknown'),
    match('protected.txt', 'high')
  ])
    expect(() => nucleiFindings([...clean, extra].join('\n'))).toThrow();
});
it('blocks High and Critical and keeps the affected account in the correct report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-policies-'));
  try {
    for (const severity of ['high', 'critical']) {
      const result = nucleiFindings([...clean, match('admin-overview.txt', severity)].join('\n'));
      expect(publish(dir, '17', result, 'Nuclei')).toBe(true);
      const admin = readFileSync(join(dir, 'en', 'nuclei-admin.html'), 'utf8');
      expect(admin).toContain(severity === 'high' ? '<td>High</td>' : '<td>Critical</td>');
      expect(admin).toContain('fluent-no-store · overview');
      expect(admin).not.toContain('/private/');
      expect(readFileSync(join(dir, 'en', 'nuclei-learner.html'), 'utf8')).toContain('No findings');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
it('limits Nuclei to local files and one cache directive per response', () => {
  const workflow = readFileSync('.github/workflows/staging-security.yml', 'utf8');
  expect(workflow).toContain('-file -pt file -t "$PWD/tools/quality/staging/rules" -target "$dir/policies"');
  expect(workflow).toContain('sh tools/quality/staging/offline.sh env');
  const rules = 'tools/quality/staging/rules/';
  expect(readdirSync(rules).sort()).toEqual(['cache.yaml', 'coverage.yaml']);
  for (const name of readdirSync(rules)) {
    const text = readFileSync(rules + name, 'utf8');
    expect(text.match(/^[\w-]+:/gm)).toEqual(['id:', 'info:', 'file:']);
  }
  const entries = ['learner.invalid/api/v1/me', 'admin.invalid/api/v1/me', 'admin.invalid/api/v1/admin/overview'].map(
    (path, i) => ({
      request: { url: 'https://' + path },
      response: {
        headers: [
          { name: 'set-cookie', value: 'secret' },
          ...(i ? [{ name: 'cache-control', value: 'private, no-store' }] : [])
        ]
      }
    })
  );
  const root = mkdtempSync(join(tmpdir(), 'fluent-policies-'));
  try {
    const dir = join(root, 'policies');
    writeCachePolicies(dir, { log: { entries } });
    expect(readdirSync(dir).sort()).toEqual(files);
    for (const file of files)
      expect(readFileSync(join(dir, file), 'utf8')).toBe(
        'cache-control: ' + (['missing.txt', 'learner-me.txt'].includes(file) ? '' : 'private, no-store') + '\n'
      );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
