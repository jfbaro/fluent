/** A section change and leaving the admin have different effects on a reply (0460). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REQUEST_TIMEOUT_MS } from '@fluent/shared/api';
import { api, discardPendingReplies, PreviousWorkspace, readFile } from './api.ts';
import { openScreen } from './screen.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([200, 401, 503])('leaves a late %i reply with its original workspace', async (status) => {
  vi.stubGlobal('fetch', async () => Response.json({}, { status }));
  const pending = api('/api/v1/admin/users', { method: 'POST' });
  discardPendingReplies();
  await expect(pending).rejects.toBeInstanceOf(PreviousWorkspace);
});

it('still reports a change made in another section of the same workspace', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ saved: true }));
  const pending = api('/api/v1/admin/settings', { method: 'PATCH' });
  openScreen();
  await expect(pending).resolves.toEqual({ saved: true });
});

it.each([
  ['GET', 'NO_RESPONSE'],
  ['PATCH', 'UNCONFIRMED']
])('takes a %s answer that stops half way as no answer', async (method, code) => {
  vi.stubGlobal('navigator', { onLine: true });
  const half = new ReadableStream({
    start(answer) {
      answer.enqueue(new TextEncoder().encode('{"saved":'));
      answer.error(new TypeError('connection lost'));
    }
  });
  vi.stubGlobal('fetch', async () => new Response(half));
  await expect(api('/api/v1/admin/settings', { method })).rejects.toMatchObject({ status: 0, code });
});

describe('a published file', () => {
  it('is given up when it goes silent', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal(
      'fetch',
      (_url: string, { signal }: RequestInit) =>
        new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)))
    );
    const failure = expect(readFile('/content/catalog.json')).rejects.toMatchObject({ status: 0, code: 'NO_RESPONSE' });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await failure;
  });

  it('is not read from an answer that failed', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html></html>', { status: 503 }));
    await expect(readFile('/')).rejects.toMatchObject({ status: 503, code: 'HTTP' });
  });
});
