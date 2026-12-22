import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { watchWavEnd } from '../../tests/support/listen.ts';

const wav = 'blob:http://127.0.0.1:8787/recording';
const failure = `Failed to load resource (${wav})`;

// The second pass on WebKit in Full 50348609796. The audio element played the same address.
async function replay({
  browser = 'webkit',
  range = 'bytes=3601372-',
  playing = wav,
  type = 'audio/wav',
  bytes = 3601372
} = {}) {
  const page = new EventEmitter();
  page.evaluate = async (read) => {
    const audio = typeof playing === 'string' ? { src: playing, currentSrc: playing, currentTime: 1 } : playing;
    vi.stubGlobal('window', { fluentAudio: audio });
    try {
      return read();
    } finally {
      vi.unstubAllGlobals();
    }
  };
  const errors = [failure, failure, 'another error'];
  const check = watchWavEnd(page, browser);
  page.emit('response', {
    url: () => wav,
    status: () => 200,
    headers: () => ({ 'content-type': type, 'content-length': String(bytes) })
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

it('a probe after Previous counts only when the same selection plays again (R474)', async () => {
  const end = { bytes: 3470876, range: 'bytes=3470876-' };
  const audio = { src: wav, currentSrc: wav, currentTime: 1, paused: false, error: null };
  for (const state of [{ paused: true }, { currentTime: 0 }, { src: wav + '-next' }, { error: { code: 3 } }]) {
    expect(await replay({ ...end, playing: { ...audio, ...state } })).toEqual([failure, failure, 'another error']);
  }
  expect(await replay({ ...end, playing: audio })).toEqual([failure, 'another error']);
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

it('a probe of a recording that played earlier in the journey counts once, and one never heard does not (R491)', async () => {
  // Full 50858225577. A 3,470,876 byte WAV played, then the visit left Listen and reloaded before the check.
  const other = wav + '-other';
  const probed = (url, played) => {
    const page = new EventEmitter();
    page.evaluate = async () => '';
    const check = watchWavEnd(page, 'webkit', played);
    page.emit('response', {
      url: () => url,
      status: () => 200,
      headers: () => ({ 'content-type': 'audio/wav', 'content-length': '3470876' })
    });
    page.emit('requestfailed', { url: () => url, headers: () => ({ range: 'bytes=3470876-' }) });
    return check;
  };
  const heard = [failure, failure];
  const check = probed(wav, new Set([other, wav]));
  await check(heard);
  await check(heard);
  expect(heard).toEqual([failure]);
  for (const played of [new Set(), new Set([other])]) {
    const silent = [failure];
    await probed(wav, played)(silent);
    expect(silent).toEqual([failure]);
  }
});

it('a probe of a recording left before its sound counts once WebKit was given its last byte', async () => {
  // R179 in Safari, 22 December 2026. The journey went to the next expression 0.5 s after this WAV loaded.
  const probed = (ranges) => {
    const page = new EventEmitter();
    page.evaluate = async () => '';
    const check = watchWavEnd(page, 'webkit');
    const answer = (status, headers) =>
      page.emit('response', { url: () => wav, status: () => status, headers: () => headers });
    answer(200, { 'content-type': 'audio/wav', 'content-length': '3426508' });
    for (const range of ranges) answer(206, { 'content-type': 'audio/wav', 'content-range': range });
    page.emit('requestfailed', { url: () => wav, headers: () => ({ range: 'bytes=3426508-' }) });
    return check;
  };
  const errors = [failure, failure];
  const check = probed(['bytes 3426476-3426507/3426508']);
  await check(errors);
  await check(errors);
  expect(errors).toEqual([failure]);
  for (const ranges of [[], ['bytes 0-1445/3426508'], ['bytes 2101248-3426506/3426508']]) {
    const short = [failure];
    await probed(ranges)(short);
    expect(short).toEqual([failure]);
  }
});
