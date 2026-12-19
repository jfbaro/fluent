/**
 * Which expressions a learner actually heard in full this session (decision 0050). Kept in memory only and never
 * saved, uploaded or turned into a rating: it exists so the spoken summary at the end tells the truth.
 *
 * Playback is followed as spans of continuous media time, closed at every jump. An expression counts when each of
 * its four recordings (expression, meaning, example, repeat) lies inside one heard span: skipping the silent wait
 * still counts, skipping speech does not, and hearing a track twice counts it once.
 */
import type { TrackTimes } from './listen-timeline.ts';

/** Slack for media clocks that report positions a few milliseconds early or late, in seconds */
const SLACK = 0.06;

export class HeardSpans {
  private spans: [number, number][] = [];
  private from: number | null = null;
  private last = 0;

  /** Continuous playback started (or resumed after a jump) at this offset */
  begin(at: number): void {
    if (this.from !== null) return;
    this.from = at;
    this.last = at;
  }

  /** Playback reached this offset without a jump */
  reach(at: number): void {
    if (this.from === null) return;
    this.last = at;
    if (at < this.from) {
      // The clock went backwards without a jump we made: treat it as one.
      this.from = at;
      return;
    }
    const last = this.spans.at(-1);
    if (last && last[0] === this.from) last[1] = Math.max(last[1], at);
    else this.spans.push([this.from, at]);
  }

  /** A jump: what follows is a new span */
  cut(): void {
    this.from = null;
  }

  /** The media moved to `to`: a jump, unless it is where playback already was (a source reloaded at its offset) */
  seek(to: number, tolerance: number): void {
    if (this.from !== null && Math.abs(to - this.last) > tolerance) this.cut();
  }

  /**
   * The same spans at other offsets, for the same recording laid out again at another speed: what was heard stays
   * heard, and playback going on from the same moment continues the same span (R104)
   */
  remap(to: (at: number) => number): HeardSpans {
    const out = new HeardSpans();
    out.spans = this.spans.map(([a, b]): [number, number] => [to(a), to(b)]);
    out.from = this.from === null ? null : to(this.from);
    out.last = to(this.last);
    return out;
  }

  /** Forget everything, for a new recording whose offsets mean something else */
  reset(): void {
    this.spans = [];
    this.from = null;
    this.last = 0;
  }

  list(): readonly [number, number][] {
    return this.spans;
  }
}

/** Whether every recording of a track lies inside one heard span */
export function heardInFull(track: TrackTimes, spans: readonly [number, number][], sampleRate: number): boolean {
  const slack = SLACK * sampleRate;
  return track.speech.every(([start, end]) => spans.some(([a, b]) => a <= start + slack && b >= end - slack));
}

/** Cards heard in full in a recording, added to the session's set */
export function addHeard(
  heard: Set<string>,
  tracks: readonly TrackTimes[],
  spans: readonly [number, number][],
  sampleRate: number
): void {
  for (const t of tracks) if (!heard.has(t.card) && heardInFull(t, spans, sampleRate)) heard.add(t.card);
}
