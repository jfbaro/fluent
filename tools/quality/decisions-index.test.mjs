// The index of decisions lists every record once, and a record named as superseded says which one replaced it.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';

const DIR = join(ROOT, 'docs/decisions');
const records = readdirSync(DIR).filter((file) => /^\d{4}-.+\.md$/.test(file));
const rows = [
  ...readFileSync(join(DIR, 'README.md'), 'utf8').matchAll(/^\| \[(\d{4})\]\(([^)]+)\) \| .+ \| (.+) \|$/gm)
];

it('lists every decision once, in order and under its own number', () => {
  expect(rows.map(([, , file]) => file)).toEqual([...records].sort());
  expect(rows.filter(([, number, file]) => !file.startsWith(number + '-'))).toEqual([]);
});

it('gives each number to one decision', () => {
  const numbers = records.map((file) => file.slice(0, 4));
  expect(numbers.filter((number, index) => numbers.indexOf(number) !== index)).toEqual([]);
});

it('names the decision that replaced a superseded one', () => {
  const silent = rows.filter(
    ([, , , status]) => /superseded|amended|extended/i.test(status) && !/\b\d{4}\b/.test(status)
  );
  expect(silent.map(([, number]) => number)).toEqual([]);
});
