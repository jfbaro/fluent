/** A download gives up on silence, never on slowness (decision 0592). */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { REQUEST_TIMEOUT_MS } from './api.ts';
import { whileHeard } from './silence.ts';

// One clock for the whole file, as in a page: what arrived is remembered from one download to the next
beforeAll(() => void vi.useFakeTimers());
afterAll(() => void vi.useRealTimers());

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

/** A download that nobody answers, and whether it was given up `ms` later */
function unanswered(waited: () => boolean) {
  const { signal } = whileHeard(waited);
  return async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    return signal.aborted;
  };
}

/** Something arrives for another download */
const arrives = (waited: boolean) => void whileHeard(() => waited).read(new Response());

it('gives a download that nobody waits for a minute, as it may only be behind the card on screen', async () => {
  const givenUpAfter = unanswered(() => false);
  expect(await givenUpAfter(4 * REQUEST_TIMEOUT_MS - 1)).toBe(false);
  expect(await givenUpAfter(1)).toBe(true);
});

it('someone waiting hears after fifteen seconds, whatever arrives in the background', async () => {
  const givenUpAfter = unanswered(() => true);
  await givenUpAfter(REQUEST_TIMEOUT_MS - 1000);
  arrives(false);
  expect(await givenUpAfter(1000)).toBe(true);
});

it('a download someone waits for keeps its place while another one they wait for arrives', async () => {
  const givenUpAfter = unanswered(() => true);
  await givenUpAfter(REQUEST_TIMEOUT_MS - 1000);
  arrives(true);
  expect(await givenUpAfter(REQUEST_TIMEOUT_MS - 1)).toBe(false);
  expect(await givenUpAfter(1), 'fifteen seconds after the last arrival').toBe(true);
});

it('one stuck download is given up after a minute, however much arrives for the others', async () => {
  const givenUpAfter = unanswered(() => true);
  for (let second = 1; second < 60; second++) {
    expect(await givenUpAfter(1000), `after ${second} seconds`).toBe(false);
    arrives(true);
  }
  expect(await givenUpAfter(1000)).toBe(true);
});

it('someone who starts to wait for a background download hears within fifteen seconds', async () => {
  let waited = false;
  const givenUpAfter = unanswered(() => waited);
  await givenUpAfter(REQUEST_TIMEOUT_MS + 1000);
  waited = true;
  expect(await givenUpAfter(REQUEST_TIMEOUT_MS)).toBe(true);
});
