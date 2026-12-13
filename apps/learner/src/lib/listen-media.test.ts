import { sha256Hex } from '@fluent/shared/digest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListenProblem, SAMPLE_RATE, fetchVerified, silentWav, wavFrom } from './listen-media.ts';

const bytes = new TextEncoder().encode('a recording').buffer as ArrayBuffer;

function answer(response: Response | Error) {
  vi.stubGlobal('fetch', async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

async function problemOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'none';
  } catch (err) {
    return err instanceof ListenProblem ? err.kind : String(err);
  }
}

describe('a recording is used only when its bytes match their digest (A11)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the bytes when they match', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    answer(new Response(bytes.slice(0)));
    expect(new Uint8Array(await fetchVerified('/audio/x.mp3', await sha256Hex(bytes)))).toEqual(new Uint8Array(bytes));
  });

  it('says invalid for other bytes, missing for a file that is not published, offline with no network', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    answer(new Response('something else'));
    expect(await problemOf(fetchVerified('/audio/x.mp3', await sha256Hex(bytes)))).toBe('invalid');
    answer(new Response('', { status: 404 }));
    expect(await problemOf(fetchVerified('/audio/x.mp3', 'abc'))).toBe('missing');
    answer(new Response('', { status: 500 }));
    expect(await problemOf(fetchVerified('/audio/x.mp3', 'abc'))).toBe('failed');
    vi.stubGlobal('navigator', { onLine: false });
    answer(new TypeError('Failed to fetch'));
    expect(await problemOf(fetchVerified('/audio/x.mp3', 'abc'))).toBe('offline');
  });

  it('lets a cancelled download end quietly, not as a problem', async () => {
    answer(new DOMException('cancelled', 'AbortError'));
    expect(await problemOf(fetchVerified('/audio/x.mp3', 'abc'))).toContain('AbortError');
  });
});

describe('a recording from a later sample', () => {
  it('is the same samples behind a header that counts only them', async () => {
    const whole = silentWav();
    const total = (whole.size - 44) / 2;
    expect(total).toBe(SAMPLE_RATE / 10);
    const part = wavFrom(whole, 1000, total);
    expect(part.size).toBe(44 + (total - 1000) * 2);
    const header = new DataView(await part.slice(0, 44).arrayBuffer());
    expect(header.getUint32(4, true)).toBe(36 + (total - 1000) * 2);
    expect(header.getUint32(40, true)).toBe((total - 1000) * 2);
    expect(wavFrom(whole, 0, total)).toBe(whole);
  });
});
