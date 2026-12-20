import { it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { writeObject, optionalText, replaceText, unlinkOnly } from './local-files.mjs';

it('a second rehearsal releases only the link to the first Worker directory (R419)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-rehearsal-'));
  try {
    const link = join(dir, 'worker');
    const file = join(dir, 'state');
    writeFileSync(file, 'saved');
    symlinkSync(dir, link, 'dir');
    unlinkOnly(link);
    expect(() => statSync(link)).toThrow();
    expect(() => unlinkOnly(file)).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('saved');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('uses an existing release object without ever rewriting it (R261)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-object-'));
  try {
    const file = join(dir, 'asset');
    const bytes = Buffer.from('release');
    writeObject(file, bytes);
    utimesSync(file, 1, 1);
    writeObject(file, bytes);
    expect(() => writeObject(file, Buffer.from('changed'))).toThrow('URL collision');
    expect(readFileSync(file)).toEqual(bytes);
    expect(statSync(file).mtimeMs).toBe(1000);
    const link = join(dir, 'link');
    symlinkSync(file, link);
    expect(() => writeObject(link, bytes)).toThrow();
    expect(statSync(file).mtimeMs).toBe(1000);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('reads optional state without following links and replaces a complete private file at once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fluent-state-'));
  try {
    const state = join(dir, 'state');
    const original = join(dir, 'other');
    expect(optionalText(state)).toBeUndefined();
    writeFileSync(original, 'private');
    symlinkSync(original, state);
    expect(() => optionalText(state)).toThrow();
    replaceText(state, 'ready');
    expect(optionalText(original)).toBe('private');
    expect(optionalText(state)).toBe('ready');
    expect(statSync(state).mode & 0o777).toBe(0o600);
    expect(() => replaceText(state, null)).toThrow();
    expect(optionalText(state)).toBe('ready');
    replaceText(state, 'finished');
    expect(optionalText(state)).toBe('finished');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
