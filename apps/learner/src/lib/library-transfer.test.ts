import { expect, it } from 'vitest';
import { libraryFits, MAX_WIDTH, transfer } from '../sw/library-transfer.ts';

const later = () => {
  let done!: (ok: boolean) => void;
  const promise = new Promise<boolean>((r) => (done = r));
  return { promise, done };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

it('starts small, widens on fast replies and narrows on slow replies', async () => {
  const widths: number[] = [];
  let now = 0;
  let running = 0;
  let started = 0;
  const files = Array.from({ length: 1200 }, (_, i) => i);
  const received: number[] = [];
  expect(
    await transfer(
      files,
      async (file) => {
        running++;
        widths.push(running);
        received.push(file);
        // The fourth window (files 28 to 59) is slow.
        now += ++started > 28 && started <= 60 ? 1000 : 5;
        await tick();
        running--;
        return true;
      },
      MAX_WIDTH,
      () => now
    )
  ).toBe(true);
  expect(received).toEqual(files);
  // The widest window an iPhone kept moving with, as measured in decision 0350
  expect(Math.max(...widths)).toBe(128);
  expect(widths.slice(60, 80).every((w) => w <= 32)).toBe(true);
});

it('starts the next file as soon as one ends, while a slow file is still out (R360)', async () => {
  const replies = new Map<number, ReturnType<typeof later>>();
  const files = Array.from({ length: 8 }, (_, i) => i);
  const done = transfer(files, (file) => {
    const reply = later();
    replies.set(file, reply);
    return reply.promise;
  });
  expect([...replies.keys()]).toEqual([0, 1, 2, 3]);
  replies.get(1)!.done(true);
  await tick();
  // File 0 is still out. A group would wait for it; the window moves on.
  expect(replies.has(4)).toBe(true);
  for (let i = 0; i < 8; i++) replies.get(i)?.done(true);
  await tick();
  for (let i = 0; i < 8; i++) replies.get(i)?.done(true);
  expect(await done).toBe(true);
});

it('a pause or refusal keeps the remaining library out of the queue', async () => {
  const sent: number[] = [];
  const files = Array.from({ length: 10000 }, (_, i) => i);
  expect(
    await transfer(files, async (file) => {
      sent.push(file);
      return false;
    })
  ).toBe(false);
  expect(sent).toEqual([0, 1, 2, 3]);
});

it('reserves space for metadata and lets the actual write decide if no estimate is available', () => {
  expect(libraryFits(50000000, { usage: 20000001, quota: 90000000 })).toBe(false);
  expect(libraryFits(50000000, { usage: 20000000, quota: 90000000 })).toBe(true);
  expect(libraryFits(300000000, { usage: 10000000, quota: 335000000 })).toBe(false);
  expect(libraryFits(300000000, {})).toBe(true);
});
