/** Read the method and access columns of the Worker contract for tests with disposable accounts (0431). */
import { readFileSync } from 'node:fs';

export function permissions() {
  const rows = readFileSync('docs/architecture/worker-routes.md', 'utf8').split('\n');
  const operations = [];
  for (const row of rows) {
    if (!/^\| [A-Z, ]+ \| `\/api\//.test(row)) continue;
    const [methods, paths, policy] = row.split(' | ').map((s) => s.trim());
    for (const method of methods.slice(2).split(', ')) {
      for (const [, raw] of paths.matchAll(/`\/api\/v1\/([^`]+)`/g)) {
        const path = raw.split('?')[0].replace(/\[(.+?)\]/, (_, suffix) => {
          if (method === 'GET' || (method === 'POST' && raw.startsWith('admin/users'))) return '';
          return suffix;
        });
        operations.push({ method, path, policy });
      }
    }
  }
  return operations;
}

export function fixturePath({ method, path }) {
  const concrete = path
    .replace(':id', 'ben')
    .replace(':gen', '1')
    .replace(':clientId', 'example')
    .replace('<key>', 'fixture')
    .replace('<kind>', 'staging-pass');
  if (path.endsWith('invitations') && ['DELETE', 'PATCH'].includes(method))
    return concrete + '/00000000-0000-0000-0000-000000000001';
  return concrete;
}
