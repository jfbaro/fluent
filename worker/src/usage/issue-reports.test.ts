import { expect, it } from 'vitest';
import { ISSUE_PICTURE_LIMIT } from '@fluent/shared/api';
import { pictureOf } from './issue-reports.ts';

const bytes = (...values: number[]) => btoa(String.fromCharCode(...values));
/** What a phone sends: a JPEG starts FF D8 FF and ends FF D9 */
const jpeg = (padding = 0) => bytes(0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(padding).fill(7), 0xff, 0xd9);

it('takes no picture as no picture', () => {
  expect(pictureOf(undefined)).toBeNull();
  expect(pictureOf(null)).toBeNull();
});

it('accepts a JPEG whatever its padding, and nothing else', () => {
  for (const padding of [0, 1, 2, 3]) expect(pictureOf(jpeg(padding))).toBe(jpeg(padding));
  expect(() => pictureOf(bytes(0x89, 0x50, 0x4e, 0x47, 0xff, 0xd9))).toThrow(); // a PNG
  expect(() => pictureOf(bytes(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3))).toThrow(); // cut short
});

it('refuses text that is not base64, an empty picture and one over the limit', () => {
  expect(() => pictureOf('')).toThrow();
  expect(() => pictureOf(42)).toThrow();
  expect(() => pictureOf('data:image/jpeg;base64,/9j/AAAA')).toThrow();
  expect(() => pictureOf('A'.repeat(ISSUE_PICTURE_LIMIT + 4))).toThrow();
});
