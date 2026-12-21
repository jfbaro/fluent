// Every relative link in the documents leads to a file that exists, and to a heading that exists when it names one (R492).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/```.*?```/gs, '');

/** A heading's address on GitHub: its words in lower case, spaces as hyphens, punctuation dropped */
const address = (heading) =>
  heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\- ]/gu, '')
    .replaceAll(' ', '-');

const known = new Map();
function headings(path) {
  if (!known.has(path)) {
    const seen = new Map();
    const found = new Set();
    for (const [, heading] of read(path).matchAll(/^#{1,6} (.+)$/gm)) {
      const name = address(heading);
      const again = seen.get(name) ?? 0;
      seen.set(name, again + 1);
      found.add(again ? `${name}-${again}` : name);
    }
    known.set(path, found);
  }
  return known.get(path);
}

/** The relative links of one document that lead nowhere */
function broken(path) {
  const text = read(path).replace(/`[^`\n]*`/g, '');
  const links = [...text.matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
  return links
    .filter((link) => !/^[a-z]+:/i.test(link))
    .filter((link) => {
      const [file, heading] = link.split('#');
      const target = file ? normalize(join(dirname(path), file)) : path;
      if (!existsSync(join(ROOT, target))) return true;
      return !!heading && target.endsWith('.md') && !headings(target).has(heading);
    })
    .map((link) => `${path} -> ${link}`);
}

it('every relative link in the documents leads somewhere (R492)', () => {
  const documents = execFileSync('git', ['ls-files', '*.md'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  expect(documents.length).toBeGreaterThan(300);
  expect(documents.flatMap(broken)).toEqual([]);
});
