/**
 * Local files the release tools read and write: missing is the only reason to start fresh, a link is never followed,
 * and a replacement lands whole through a temporary file and a rename.
 */
import {
  constants,
  lstatSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const readFlag = constants.O_RDONLY | constants.O_NOFOLLOW;

/** Detach a temporary link without touching the target or replacing an ordinary file. */
export function unlinkOnly(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return;
  if (!entry.isSymbolicLink()) throw new Error(`Expected a symbolic link at ${path}`);
  unlinkSync(path);
}

/** Missing is the only reason to start fresh. Never follow a link to a different file. */
export function optionalText(path) {
  try {
    return readFileSync(path, { encoding: 'utf8', flag: readFlag });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}

/** Write beside the destination so the rename switches between two complete versions. */
export function replaceText(path, text) {
  const dir = mkdtempSync(join(dirname(path), '.fluent-'));
  try {
    const file = join(dir, 'new');
    writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
    renameSync(file, path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Release keys are immutable, including when two identical objects share a key. */
export function writeObject(path, bytes) {
  try {
    writeFileSync(path, bytes, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (!readFileSync(path, { flag: readFlag }).equals(bytes))
      throw new Error('URL collision with different bytes: ' + path);
  }
}

/** The repository's root folder, whichever tool asks */
export const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
