/** A download gives up on silence, never on slowness (decision 0592). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { REQUEST_TIMEOUT_MS } from './api.ts';
import { whileHeard } from './silence.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** An answer that sends one letter every `every` ms and, after `letters` of them, ends or goes silent */
function answer(signal: AbortSignal, letters: number, every: number, ends: boolean): Response {
  let sent = 0;
  const body = new ReadableStream({
    start(out) {
      const timer = setInterval(() => {
        if (sent++ < letters) return out.enqueue(new TextEncoder().encode('a'));
        clearInterval(timer);
        if (ends) out.close();
      }, every);
      signal.addEventListener('abort', () => out.error(signal.reason));
    }
  });
  return new Response(body, { status: 206, headers: { 'Content-Range': 'bytes 0-11/12' } });
}

it('reads a slow download to its end, however long it takes in all', async () => {
  const { signal, read } = whileHeard();
  const slow = read(answer(signal, 12, REQUEST_TIMEOUT_MS - 1000, true));
  expect([slow.status, slow.headers.get('Content-Range')]).toEqual([206, 'bytes 0-11/12']);
  const text = slow.text();
  await vi.advanceTimersByTimeAsync(13 * REQUEST_TIMEOUT_MS);
  await expect(text).resolves.toBe('a'.repeat(12));
  expect(vi.getTimerCount(), 'nothing is left running').toBe(0);
});

it('gives up on a download that goes silent half way', async () => {
  const { signal, read } = whileHeard();
  const failure = expect(read(answer(signal, 3, 100, false)).text()).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(400 + REQUEST_TIMEOUT_MS);
  await failure;
});

it('gives up on a request that nobody answers, and gives an answer that has started its own fifteen seconds', async () => {
  const { signal, read } = whileHeard();
  await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
  expect(signal.aborted).toBe(false);
  void read(new Response(new ReadableStream()));
  await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
  expect(signal.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(signal.aborted).toBe(true);
});
