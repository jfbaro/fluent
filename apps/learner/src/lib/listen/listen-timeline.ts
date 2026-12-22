/**
 * Where every piece of a Listen script falls in its recording (decision 0051). Pure: takes the length of each
 * recording in samples and returns exact sample offsets, so the screen, Previous and Next, the countdown and the
 * count of heard expressions all read one table.
 *
 * The session plays at the chosen speed with the pitch kept (the media element's playbackRate). Speech and the beats
 * between clauses slow down with it; the wait to recall must not, so it is written `rate` times as long: at 0.5×
 * a ten-second wait is five seconds of recorded silence, which plays for exactly ten.
 */
import type { Phase, Piece, Script } from './listen-script.ts';

export interface Placed {
  piece: Piece;
  /** Sample offsets in the session recording, end exclusive */
  start: number;
  end: number;
}

export interface TrackTimes {
  /** Position in the whole list, from 0 */
  index: number;
  card: string;
  /** First sample of the track, its lead-in included */
  start: number;
  /** The soft cue just before the expression: where Previous, Next and the list sheet land */
  cue: number;
  /** The silent wait: from the end of the expression to the reveal cue */
  think: number;
  reveal: number;
  /** The expression, meaning, example and repeat: heard in full, the track counts (listen-count.ts) */
  speech: [number, number][];
  end: number;
}

export interface Timeline {
  sampleRate: number;
  rate: number;
  placed: Placed[];
  tracks: TrackTimes[];
  /** End of the opening lines: where Skip intro lands */
  openingEnd: number;
  closingStart: number;
  length: number;
}

/** Samples of silence for a piece that is not a recording */
export function silenceLength(piece: Piece, rate: number, sampleRate: number): number | null {
  if (piece.kind === 'beat') return Math.round((piece.ms / 1000) * sampleRate);
  if (piece.kind === 'think') return Math.round(piece.seconds * rate * sampleRate);
  return null;
}

/**
 * Lays out a script. `lengthOf` gives the samples of a recorded piece (a sound, a cue or a clip), already trimmed
 * to its audible start and end, so the wait starts on the last audible sample of the expression.
 */
export function layout(script: Script, lengthOf: (piece: Piece) => number, rate: number, sampleRate: number): Timeline {
  const placed: Placed[] = [];
  let at = 0;
  const put = (piece: Piece) => {
    const n = silenceLength(piece, rate, sampleRate) ?? lengthOf(piece);
    placed.push({ piece, start: at, end: at + n });
    at += n;
  };
  script.opening.forEach(put);
  const openingEnd = at;
  const tracks: TrackTimes[] = script.tracks.map((track) => {
    const start = at;
    const from = placed.length;
    track.pieces.forEach(put);
    const mine = placed.slice(from);
    const first = (phase: Phase) => mine.find((p) => p.piece.phase === phase)?.start ?? start;
    const think = mine.find((p) => p.piece.kind === 'think')!;
    return {
      index: track.index,
      card: track.card,
      start,
      cue: first('term'),
      think: think.start,
      reveal: think.end,
      speech: mine.filter((p) => p.piece.kind === 'clip').map((p): [number, number] => [p.start, p.end]),
      end: at
    };
  });
  const closingStart = at;
  script.closing.forEach(put);
  return { sampleRate, rate, placed, tracks, openingEnd, closingStart, length: at };
}

/** The track playing at a sample offset, or -1 in the opening and closing */
export function trackAt(timeline: Timeline, sample: number): number {
  for (let i = timeline.tracks.length - 1; i >= 0; i--) {
    const t = timeline.tracks[i]!;
    if (sample >= t.start && sample < t.end) return i;
  }
  return -1;
}

/** The phase playing at a sample offset */
export function phaseAt(timeline: Timeline, sample: number): Phase {
  if (sample >= timeline.length) return 'closing';
  for (const p of timeline.placed) if (sample < p.end) return p.piece.phase;
  return 'closing';
}

/** Whole seconds left before the meaning, in real time; null outside the wait */
export function secondsToMeaning(timeline: Timeline, track: TrackTimes, sample: number): number | null {
  if (sample < track.think || sample >= track.reveal) return null;
  return Math.max(1, Math.ceil((track.reveal - sample) / timeline.sampleRate / timeline.rate - 1e-6));
}

/** Real-time length of a timeline, in seconds */
export function seconds(timeline: Timeline): number {
  return timeline.length / timeline.sampleRate / timeline.rate;
}

/**
 * When each track begins, in real seconds from the first one, and how long the tracks last together (the opening and
 * the closing left out): the time the learner's place in a pass is read from (listen-time.ts)
 */
export function trackStarts(timeline: Timeline): { starts: Float64Array; total: number } {
  const first = timeline.tracks[0]?.start ?? 0;
  const real = timeline.sampleRate * timeline.rate;
  return {
    starts: Float64Array.from(timeline.tracks, (track) => (track.start - first) / real),
    total: (timeline.closingStart - first) / real
  };
}

/**
 * The offset in `to` of the moment at `at` in `from`, for the same script laid out at another speed (R104): the same
 * piece, at the same share of its length. Only the silent waits change length with the speed.
 */
export function samePlace(from: Timeline, to: Timeline, at: number): number {
  const i = from.placed.findIndex((p) => at < p.end);
  const a = from.placed[i];
  const b = to.placed[i];
  if (!a || !b) return to.length;
  const length = a.end - a.start;
  return b.start + (length > 0 ? Math.round(((at - a.start) * (b.end - b.start)) / length) : 0);
}
