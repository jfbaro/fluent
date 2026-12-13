/**
 * Listen's recordings on the phone (decision 0051): fetch each clip through the service worker, check its SHA-256,
 * decode it, trim it to its audible start and end, and assemble a whole session into one WAV file that a single
 * audio element plays. One continuous file keeps playing with the screen locked, when no script may run between
 * clips; the timeline (listen-timeline.ts) says where everything is in it.
 */
import type { ClipRef } from '@fluent/shared/catalog';
import { sha256Hex } from '@fluent/shared/digest';
import type { ListenLocale } from '@fluent/shared/release';
import type { Piece } from './listen-script.ts';
import type { Timeline } from './listen-timeline.ts';

/** Google's voices record at 24 kHz; everything is decoded and assembled at that rate */
export const SAMPLE_RATE = 24_000;

/** 16-bit mono samples at SAMPLE_RATE, as they go into the session's WAV file */
export type Samples = Int16Array<ArrayBuffer>;

export type ProblemKind = 'offline' | 'missing' | 'invalid' | 'storage' | 'failed';

/** Why a list cannot play: what the screen explains. `language` names recordings that are not published yet. */
export class ListenProblem extends Error {
  constructor(
    readonly kind: ProblemKind,
    readonly language: ListenLocale | null = null
  ) {
    super(language ? `${kind} ${language}` : kind);
  }
}

/** A complete object whose bytes match their digest. The service worker verifies and keeps it; so does this. */
export async function fetchVerified(url: string, expected: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'same-origin', signal });
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') throw err;
    throw new ListenProblem(navigator.onLine ? 'failed' : 'offline');
  }
  if (res.status === 404) throw new ListenProblem('missing');
  if (res.status !== 200) throw new ListenProblem(navigator.onLine ? 'failed' : 'offline');
  const bytes = await res.arrayBuffer();
  if ((await sha256Hex(bytes)) !== expected) throw new ListenProblem('invalid');
  return bytes;
}

let decoder: OfflineAudioContext | null = null;

/** Mono samples at the session rate, from the start of the sound to its end; the silence around it is removed */
export async function decode(bytes: ArrayBuffer): Promise<Samples> {
  decoder ??= new OfflineAudioContext(1, 1, SAMPLE_RATE);
  let buffer: AudioBuffer;
  try {
    buffer = await decoder.decodeAudioData(bytes);
  } catch {
    throw new ListenProblem('invalid');
  }
  const mono = buffer.getChannelData(0);
  if (buffer.numberOfChannels > 1) {
    const other = buffer.getChannelData(1);
    for (let i = 0; i < mono.length; i++) mono[i] = (mono[i]! + other[i]!) / 2;
  }
  const [from, to] = audible(mono, SAMPLE_RATE);
  return toInt16(mono.subarray(from, to));
}

/** -55 dB, the level the mastering step trims at */
const QUIET = 10 ** (-55 / 20);

/** Where the sound starts and ends, with 5 ms kept on either side so no consonant is clipped */
export function audible(samples: Float32Array, sampleRate: number): [number, number] {
  let first = 0;
  while (first < samples.length && Math.abs(samples[first]!) < QUIET) first++;
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]!) < QUIET) last--;
  if (first >= samples.length) return [0, 0];
  const keep = Math.round(0.005 * sampleRate);
  return [Math.max(0, first - keep), Math.min(samples.length, last + 1 + keep)];
}

export function toInt16(samples: Float32Array): Samples {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]!));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

const HEADER_BYTES = 44;

function wavHeader(samples: number, sampleRate: number): ArrayBuffer {
  const h = new DataView(new ArrayBuffer(HEADER_BYTES));
  const text = (at: number, s: string) => [...s].forEach((c, i) => h.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  h.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true); // PCM
  h.setUint16(22, 1, true); // mono
  h.setUint32(24, sampleRate, true);
  h.setUint32(28, sampleRate * 2, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  text(36, 'data');
  h.setUint32(40, samples * 2, true);
  return h.buffer;
}

const SILENCE = new Int16Array(SAMPLE_RATE);

/**
 * One WAV file for a timeline: each recording at its offset, real zero samples between them. The parts are
 * handed to a Blob as they are, so the session is never copied into one large array first.
 */
export function assemble(timeline: Timeline, samplesOf: (piece: Piece) => Samples): Blob {
  const parts: BlobPart[] = [wavHeader(timeline.length, timeline.sampleRate)];
  for (const p of timeline.placed) {
    const n = p.end - p.start;
    if (p.piece.kind === 'beat' || p.piece.kind === 'think') {
      for (let left = n; left > 0; left -= SILENCE.length)
        parts.push(SILENCE.subarray(0, Math.min(left, SILENCE.length)));
    } else {
      const s = samplesOf(p.piece);
      if (s.length !== n) throw new Error('listen: a recording changed length after layout');
      parts.push(s);
    }
  }
  return new Blob(parts, { type: 'audio/wav' });
}

/** A tenth of a second of silence: played on the tap that starts preparing, so the phone lets the session play later */
/**
 * The same recording from a sample on, as its own WAV file: a new header in front of the original bytes, which a Blob
 * shares rather than copies. Playing this from its start replaces a seek, which some engines do late or not at all.
 */
export function wavFrom(wav: Blob, from: number, total: number): Blob {
  if (from <= 0) return wav;
  return new Blob([wavHeader(total - from, SAMPLE_RATE), wav.slice(HEADER_BYTES + from * 2)], { type: 'audio/wav' });
}

export function silentWav(): Blob {
  const n = SAMPLE_RATE / 10;
  return new Blob([wavHeader(n, SAMPLE_RATE), new Int16Array(n)], { type: 'audio/wav' });
}

/** Rough length of an MP3 clip before it is downloaded: the recordings are 64 kbps (decision 0005) */
export function estimatedSamples(ref: ClipRef): number {
  return Math.round((ref[2] / 8000) * SAMPLE_RATE);
}
