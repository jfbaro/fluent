import { sha256Hex } from '@fluent/shared/digest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListenProblem, fetchVerified } from './listen-media.ts';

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
