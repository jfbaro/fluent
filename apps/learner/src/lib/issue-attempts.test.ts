import { afterEach, expect, it, vi } from 'vitest';
import { queueAttempt, sendAttempts } from './issue-attempts.ts';

afterEach(() => vi.unstubAllGlobals());

it('a dropped upload waits for its account and switching sharing off strips every queued retry before sending (R237)', async () => {
  const store: Record<string, string> = {};
  vi.stubGlobal(
    'localStorage',
    Object.assign(store, {
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      getItem: (key: string) => store[key],
      removeItem: (key: string) => {
        delete store[key];
      }
    })
  );
  const connection = { onLine: true };
  vi.stubGlobal('navigator', connection);
  const send = vi.fn().mockRejectedValueOnce(new TypeError()).mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', send);
  const id = queueAttempt('first', { platform: 'ios', interfaceLanguage: 'fr' });
  await sendAttempts('other', true, true);
  expect(send).not.toHaveBeenCalled();
  await expect(sendAttempts('first', true, true)).rejects.toThrow();
  // A dropped first retry must not leave another tap with its account attached.
  queueAttempt('first', { platform: 'ios', interfaceLanguage: 'fr' });
  send.mockRejectedValueOnce(new TypeError());
  await expect(sendAttempts('first', false, true)).rejects.toThrow();
  expect(JSON.stringify(store)).not.toContain('first');
  connection.onLine = false;
  await sendAttempts('first', false, true);
  expect(JSON.stringify(store)).not.toContain('first');
  connection.onLine = true;
  await sendAttempts('first', true, true);
  expect(send).toHaveBeenCalledWith(
    '/api/v1/issue-attempts',
    expect.objectContaining({ credentials: 'omit', body: JSON.stringify({ id }) })
  );
  await sendAttempts('first', true, true);
  expect(send).toHaveBeenCalledTimes(4);
});
