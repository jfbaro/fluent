import { expect, it } from 'vitest';
import { groupedWriter } from '../sw/receipts.ts';

it('receipts that arrive during a write share the next write, and each waits for its own (R361)', async () => {
  const writes: number[][] = [];
  let finish!: () => void;
  const write = groupedWriter<number>(async (batch) => {
    writes.push(batch);
    await new Promise<void>((r) => (finish = r));
  });
  const first = write(1);
  await Promise.resolve();
  const rest = [2, 3, 4].map((n) => write(n));
  let restDone = false;
  void Promise.all(rest).then(() => (restDone = true));
  finish();
  await first;
  expect(restDone).toBe(false);
  await new Promise((r) => setTimeout(r, 0));
  finish();
  await Promise.all(rest);
  expect(writes).toEqual([[1], [2, 3, 4]]);
});

it('a refused write fails only its own receipts', async () => {
  let refuse = true;
  const write = groupedWriter<number>(async () => {
    if (refuse) throw new DOMException('full', 'QuotaExceededError');
  });
  await expect(write(1)).rejects.toThrow('full');
  refuse = false;
  await expect(write(2)).resolves.toBeUndefined();
});
