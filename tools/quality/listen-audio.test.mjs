import { EventEmitter } from 'node:events';
import { expect, it } from 'vitest';
import { watchWavEnd } from '../../tests/support/listen.ts';

const wav = 'blob:http://127.0.0.1:8787/recording';
const failure = `Failed to load resource (${wav})`;

// The second pass on WebKit in Full 50348609796. The audio element played the same address.
async function replay({ browser = 'webkit', range = 'bytes=3601372-', playing = wav, type = 'audio/wav' } = {}) {
  const page = new EventEmitter();
  page.evaluate = async () => playing;
  const errors = [failure, failure, 'another error'];
  const check = watchWavEnd(page, browser);
  page.emit('response', {
    url: () => wav,
    status: () => 200,
    headers: () => ({ 'content-type': type, 'content-length': '3601372' })
  });
  page.emit('requestfailed', { url: () => wav, headers: () => ({ range }) });
  await check(errors);
  return errors;
}

it('only a WebKit probe beyond a playing WAV accounts for one console message (R267)', async () => {
  expect(await replay()).toEqual([failure, 'another error']);
  for (const change of [
    { browser: 'chromium' },
    { range: 'bytes=3601371-' },
    { range: 'bytes=3601373-' },
    { playing: '' },
    { playing: wav + '-other' },
    { type: 'text/plain' }
  ])
    expect(await replay(change)).toEqual([failure, failure, 'another error']);
});

it('checking each expression in Shuffle can account for the WebKit end probe only once (R471)', async () => {
  const page = new EventEmitter();
  const check = watchWavEnd(page, 'webkit');
  const errors = [failure, failure];
  // Full 50795273131. A 3,426,508 byte WAV ends at byte 3,426,507.
  page.emit('response', {
    url: () => wav,
    status: () => 200,
    headers: () => ({ 'content-type': 'audio/wav', 'content-length': '3426508' })
  });
  page.emit('requestfailed', { url: () => wav, headers: () => ({ range: 'bytes=3426508-' }) });
  page.evaluate = async () => wav + '-previous';
  await check(errors);
  expect(errors).toEqual([failure, failure]);
  page.evaluate = async () => wav;
  await check(errors);
  await check(errors);
  expect(errors).toEqual([failure]);
});
