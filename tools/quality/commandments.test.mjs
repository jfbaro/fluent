// The commandments are cited by number, so the numbers run in reading order and every citation leads to the right section (0515).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const sectionOf = new Map();
let section = '';
for (const line of read('docs/commandments.md').split('\n')) {
  const [, heading] = line.match(/^## (.+)$/) ?? [];
  if (heading)
    section = heading
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, '')
      .replaceAll(' ', '-');
  const [, number] = line.match(/^(\d+)\. \*\*/) ?? [];
  if (number) sectionOf.set(Number(number), section);
}

it('numbers the rules from 1 in the order they are read', () => {
  expect(sectionOf.size).toBeGreaterThan(40);
  expect([...sectionOf.keys()]).toEqual([...sectionOf.keys()].map((_, index) => index + 1));
});

it('sends every link that cites a rule to the section that holds it', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.md'], { cwd: ROOT, encoding: 'utf8' });
  const links = files
    .split('\n')
    .filter((path) => path && existsSync(join(ROOT, path)))
    .flatMap((path) =>
      [...read(path).matchAll(/\[(?:rules?|commandments?) (\d+)[^\]]*\]\([^)#]*commandments\.md(?:#([^)]*))?\)/gi)].map(
        ([, number, anchor]) => ({ path, number: Number(number), anchor })
      )
    );
  expect(links.length).toBeGreaterThan(10);
  expect(
    links.filter(({ number, anchor }) => !sectionOf.has(number) || (anchor && anchor !== sectionOf.get(number)))
  ).toEqual([]);
});
