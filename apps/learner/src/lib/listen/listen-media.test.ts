import { sha256Hex } from '@fluent/shared/digest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListenProblem, SAMPLE_RATE, assemble, fetchVerified } from './listen-media.ts';
import type { Piece } from './listen-script.ts';
import type { Timeline } from './listen-timeline.ts';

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

describe('a session from a later sample', () => {
  const cue: Piece = { kind: 'cue', cue: 'a', phase: 'opening' };
  const clipPiece: Piece = { kind: 'clip', slot: 'term', card: 'c1', phase: 'term' };
  const words = Int16Array.from({ length: 100 }, (_, i) => i + 1);
  const term = Int16Array.from({ length: 50 }, (_, i) => -(i + 1));
  const timeline: Timeline = {
    sampleRate: SAMPLE_RATE,
    rate: 1,
    placed: [
      { piece: cue, start: 0, end: 100 },
      { piece: { kind: 'beat', ms: 10, phase: 'opening' }, start: 100, end: 340 },
      { piece: clipPiece, start: 340, end: 390 }
    ],
    tracks: [],
    openingEnd: 340,
    closingStart: 390,
    length: 390
  };
  const samplesOf = (piece: Piece) => (piece === cue ? words : term);
  const samples = async (wav: Blob) => new Int16Array(await wav.slice(44).arrayBuffer());

  it('is the same samples from there, behind a header that counts only them', async () => {
    const whole = await samples(assemble(timeline, samplesOf));
    expect(whole.length).toBe(390);
    for (const from of [0, 1, 99, 100, 150, 339, 340, 389]) {
      const wav = assemble(timeline, samplesOf, from);
      expect(wav.size).toBe(44 + (390 - from) * 2);
      const header = new DataView(await wav.slice(0, 44).arrayBuffer());
      expect(header.getUint32(4, true)).toBe(36 + (390 - from) * 2);
      expect(header.getUint32(40, true)).toBe((390 - from) * 2);
      expect([...(await samples(wav))]).toEqual([...whole.subarray(from)]);
    }
  });

  it('refuses a recording whose length changed after layout', () => {
    expect(() => assemble(timeline, (piece) => (piece === cue ? words.subarray(1) : term))).toThrow(/changed length/);
  });
});
