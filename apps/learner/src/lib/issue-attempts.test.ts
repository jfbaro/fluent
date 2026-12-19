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

it('a damaged saved attempt and a storage that refuses writes never stop a report or the attempts after it (R310)', async () => {
  const store: Record<string, string> = { 'fluent.issue.broken': '{not json' };
  let full = true;
  vi.stubGlobal(
    'localStorage',
    Object.assign(store, {
      setItem: (key: string, value: string) => {
        if (full) throw new DOMException('quota', 'QuotaExceededError');
        store[key] = value;
      },
      getItem: (key: string) => store[key] ?? null,
      removeItem: (key: string) => {
        delete store[key];
      }
    })
  );
  vi.stubGlobal('navigator', { onLine: true });
  const send = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', send);
  expect(() => queueAttempt('first', { platform: 'ios', interfaceLanguage: 'en' })).not.toThrow();
  full = false;
  const id = queueAttempt(null, { platform: 'ios', interfaceLanguage: 'en' });
  await sendAttempts('first', true, true);
  expect(send).toHaveBeenCalledWith(
    '/api/v1/issue-attempts',
    expect.objectContaining({ body: JSON.stringify({ id }) })
  );
  expect(Object.keys(store).filter((key) => key.startsWith('fluent.issue.'))).toEqual([]);
});
