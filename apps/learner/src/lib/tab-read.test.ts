import { describe, expect, it, vi } from 'vitest';
import { tabRead } from './tab-read.ts';

describe('a read started by a tab tap', () => {
  const db = { account: 1 };
  const route = { path: '/progress' };

  it('hands off one pending read and never turns it into a history cache', async () => {
    let resolve!: (n: number) => void;
    const promise = new Promise<number>((done) => (resolve = done));
    const read = vi.fn().mockReturnValueOnce(promise).mockResolvedValue(2);
    const reports = tabRead(read);
    const first = reports.prepare(db, 4);
    first.attach(route);
    expect(reports.take(route, db, 4)).toBe(promise);
    resolve(1);
    await expect(first.ready).resolves.toBe(1);
    await expect(reports.take(route, db, 4)).resolves.toBe(2);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('matches the route object, database and revision and discards a stale answer', async () => {
    for (const [visit, account, revision] of [
      [{ ...route }, db, 4],
      [route, { ...db }, 4],
      [route, db, 5]
    ] as const) {
      const read = vi.fn().mockResolvedValueOnce('earlier').mockResolvedValue('now');
      const reports = tabRead(read);
      const first = reports.prepare(db, 4);
      await first.ready;
      first.attach(route);
      await expect(reports.take(visit, account, revision)).resolves.toBe('now');
      if (visit === route) await expect(reports.take(route, db, 4)).resolves.toBe('now');
    }
  });

  it('leaves errors for the screen to handle and reads afresh on retry', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue('ok');
    const reports = tabRead(read);
    const first = reports.prepare(db, 1);
    await expect(first.ready).rejects.toThrow('unavailable');
    first.attach(route);
    await expect(reports.take(route, db, 1)).rejects.toThrow('unavailable');
    await expect(reports.take(route, db, 1)).resolves.toBe('ok');
  });
});
