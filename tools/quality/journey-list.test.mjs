import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

it('lists support journeys before the local Worker creates its settings (R226)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-list-'));
  try {
    for (const file of [
      'package.json',
      'tests/browser/support.spec.ts',
      'tests/browser/fixtures.ts',
      'tests/support/fluent.ts'
    ])
      cpSync(file, join(dir, file));
    for (const path of ['node_modules', 'tools']) symlinkSync(resolve(path), join(dir, path), 'dir');
    const output = execFileSync(
      process.execPath,
      [resolve('node_modules/@playwright/test/cli.js'), 'test', 'tests/browser/support.spec.ts', '--list'],
      { cwd: dir, encoding: 'utf8' }
    );
    expect(output).toContain('Ko-fi payments are verified');
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
