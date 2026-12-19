import { expect, it } from 'vitest';
import { libraryFits, transfer } from '../sw/library-transfer.ts';

it('starts small, grows on fast replies and backs off on slow replies', async () => {
  const sizes: number[] = [];
  let now = 0;
  const files = Array.from({ length: 600 }, (_, i) => i);
  const received: number[] = [];
  expect(
    await transfer(
      files,
      async (group) => {
        sizes.push(group.length);
        received.push(...group);
        now += sizes.length === 4 ? 16000 : 150;
        return true;
      },
      () => now
    )
  ).toBe(true);
  expect(received).toEqual(files);
  expect(sizes.slice(0, 6)).toEqual([4, 8, 16, 32, 16, 32]);
  expect(Math.max(...sizes)).toBe(64);
});
it('a pause or refusal keeps the remaining library out of the queue', async () => {
  const groups: number[][] = [];
  const files = Array.from({ length: 10000 }, (_, i) => i);
  expect(
    await transfer(files, async (group) => {
      groups.push(group);
      return false;
    })
  ).toBe(false);
  expect(groups).toEqual([[0, 1, 2, 3]]);
});
it('reserves space for metadata and lets the actual write decide if no estimate is available', () => {
  expect(libraryFits(50000000, { usage: 20000001, quota: 90000000 })).toBe(false);
  expect(libraryFits(50000000, { usage: 20000000, quota: 90000000 })).toBe(true);
  expect(libraryFits(300000000, { usage: 10000000, quota: 335000000 })).toBe(false);
  expect(libraryFits(300000000, {})).toBe(true);
});
