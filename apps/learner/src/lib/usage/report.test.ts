import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '../api.ts';
import { reportSender } from './report.ts';

vi.mock('../api.ts', () => ({ api: vi.fn() }));
const request = vi.mocked(api);
const say = (message: string, extra: object = {}) => ({ message, ...extra });
beforeEach(() => {
  request.mockReset().mockResolvedValue({ accepted: true });
});

it('keeps an empty draft off the network', async () => {
  await expect(reportSender('one')(say('  \n  '))).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it('retries the same message after a lost reply without sending a second key or adding device data', async () => {
  const send = reportSender('one');
  request.mockRejectedValueOnce(new TypeError());
  await expect(send(say('  No sound '))).rejects.toThrow();
  await send(say('No sound'));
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
  await expect(send(say('No sound'))).rejects.toThrow();
  await send(say('No sound in Listen'));
  await reportSender('two')(say('No sound in Listen'));
  const keys = request.mock.calls.map(([, init]) => (init!.body as { id: string }).id);
  expect(new Set(keys).size).toBe(3);
});

it('sends the picture as base64 without its prefix, and another picture is another report (0523)', async () => {
  const send = reportSender('one');
  await send(say('No sound', { picture: 'data:image/jpeg;base64,/9j/AAAA' }));
  await send(say('No sound', { picture: 'data:image/jpeg;base64,/9j/BBBB' }));
  await send(say('No sound', { picture: 'data:image/jpeg;base64,/9j/BBBB' }));
  const bodies = request.mock.calls.map(([, init]) => init!.body as { id: string; picture?: string });
  expect(bodies.map((b) => b.picture)).toEqual(['/9j/AAAA', '/9j/BBBB', '/9j/BBBB']);
  expect(bodies[0]!.id).not.toBe(bodies[1]!.id);
  expect(bodies[2]!.id).toBe(bodies[1]!.id);
});

it('carries the app and device only when it is given them', async () => {
  const details = { release: '12·a1b2c3d4', platform: 'ios', standalone: true, interfaceLanguage: 'en' } as const;
  await reportSender('one')(say('No sound', { details }));
  expect((request.mock.calls[0]![1]!.body as { details?: unknown }).details).toEqual(details);
});
