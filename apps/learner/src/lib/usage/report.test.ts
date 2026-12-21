import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '../api.ts';
import { reportSender } from './report.ts';

vi.mock('../api.ts', () => ({ api: vi.fn() }));
const request = vi.mocked(api);
beforeEach(() => {
  request.mockReset().mockResolvedValue({ accepted: true });
});

it('keeps an empty draft off the network', async () => {
  await expect(reportSender('one')('  \n  ')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('retries the same message after a lost reply without sending a second key or adding device data', async () => {
  const send = reportSender('one');
  request.mockRejectedValueOnce(new TypeError());
  await expect(send('  No sound ')).rejects.toThrow();
  await send('No sound');
  const [first, retry] = request.mock.calls;
  expect(first).toEqual([
    '/api/v1/issue-reports',
    { body: { id: expect.any(String), accountId: 'one', message: 'No sound' } }
  ]);
  expect(retry).toEqual(first);
});

it('requires a real acknowledgement and keeps edits and different accounts separate', async () => {
  const send = reportSender('one');
  request.mockResolvedValueOnce({});
  await expect(send('No sound')).rejects.toThrow();
  await send('No sound in Listen');
  await reportSender('two')('No sound in Listen');
  const keys = request.mock.calls.map(([, init]) => (init!.body as { id: string }).id);
  expect(new Set(keys).size).toBe(3);
});
