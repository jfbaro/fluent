import { describe, expect, it } from 'vitest';
import { codePlace, eventPlace, faultName, fileKind, mediaFault, speechFault } from './faults.ts';

const ORIGIN = 'https://fluent.jfbaro.workers.dev';

describe('fault names (decision 0116)', () => {
  it('keeps a built-in or own error name, and nothing that could be text', () => {
    expect(faultName(new TypeError('x'))).toBe('TypeError');
    expect(faultName(new DOMException('full', 'QuotaExceededError'))).toBe('QuotaExceededError');
    expect(faultName(Object.assign(new Error('blocked'), { name: 'BlockedError' }))).toBe('BlockedError');
    expect(faultName({ name: 'Cannot read properties of undefined' })).toBe('');
    expect(faultName({ name: 'jean@example.com' })).toBe('');
    expect(faultName('TypeError')).toBe('');
    expect(faultName(null)).toBe('');
    expect(faultName(undefined)).toBe('');
    const hostile = {
      get name(): string {
        throw new Error('no');
      }
    };
    expect(faultName(hostile)).toBe('');
  });
});

describe('places in Fluent’s own code', () => {
  it('reads Chrome’s stack and prefers a frame outside the vendor chunk', () => {
    const stack = [
      'TypeError: Cannot read properties of undefined (reading "x")',
      `    at Ve (${ORIGIN}/assets/vendor-Dk3x_1aB.js:1:5000)`,
      `    at r.rate (${ORIGIN}/assets/index-B1c2D3e4.js:1:2345)`,
      `    at ${ORIGIN}/assets/index-B1c2D3e4.js:1:999`
    ].join('\n');
    expect(codePlace(stack, ORIGIN)).toBe('index-B1c2D3e4.js:1:2345');
  });

  it('reads Safari’s stack, and the service worker’s own script', () => {
    expect(codePlace(`rate@${ORIGIN}/assets/Study-x9.js:1:42\n@${ORIGIN}/assets/index-a.js:1:7`, ORIGIN)).toBe(
      'Study-x9.js:1:42'
    );
    expect(codePlace(`navigate@${ORIGIN}/sw.js:1:300`, ORIGIN)).toBe('sw.js:1:300');
  });

  it('works on a local address with a port', () => {
    expect(codePlace('at f (http://127.0.0.1:8787/assets/index-Q.js:1:2)', 'http://127.0.0.1:8787')).toBe(
      'index-Q.js:1:2'
    );
  });

  it('falls back to the vendor chunk, and names nothing outside Fluent’s scripts', () => {
    expect(codePlace(`at f (${ORIGIN}/assets/vendor-A.js:1:5)`, ORIGIN)).toBe('vendor-A.js:1:5');
    expect(codePlace('at f (chrome-extension://abc/content.js:1:2)', ORIGIN)).toBe('');
    expect(codePlace('at f (https://evil.example/assets/index-a.js:1:2)', ORIGIN)).toBe('');
    expect(codePlace(`at f (${ORIGIN}/privacy?email=jean@example.com:1:2)`, ORIGIN)).toBe('');
    expect(codePlace(`at f (${ORIGIN}/content/catalog-a.json:1:2)`, ORIGIN)).toBe('');
    expect(codePlace(undefined, ORIGIN)).toBe('');
  });

  it('uses the error event’s own place when the error has no stack', () => {
    expect(eventPlace({ error: null, filename: `${ORIGIN}/assets/index-a.js`, lineno: 1, colno: 9 }, ORIGIN)).toBe(
      'index-a.js:1:9'
    );
    expect(eventPlace({ error: { stack: `at f (${ORIGIN}/assets/x-b.js:1:3)` }, filename: '' }, ORIGIN)).toBe(
      'x-b.js:1:3'
    );
    expect(eventPlace({ error: null, filename: '' }, ORIGIN)).toBe('');
  });

  it('names the kind of file a download was', () => {
    expect(fileKind('/assets/index-a.js')).toBe('assets');
    expect(fileKind('/audio/ab/cd.m4a')).toBe('audio');
    expect(fileKind('/sw.js')).toBe('');
  });
});

describe('audio faults', () => {
  it('names a media error by its code and a speech error by its own words', () => {
    expect(faultName(mediaFault({ code: 3 }))).toBe('MediaDecode');
    expect(faultName(mediaFault({ code: 4 }))).toBe('MediaUnsupported');
    expect(faultName(mediaFault(null))).toBe('');
    expect(faultName(speechFault('synthesis-failed'))).toBe('SynthesisFailed');
    expect(faultName(speechFault('audio-busy'))).toBe('AudioBusy');
    expect(faultName(speechFault('network'))).toBe('Network');
  });
});
