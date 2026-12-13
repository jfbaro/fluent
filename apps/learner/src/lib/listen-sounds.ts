/**
 * Listen's five short sounds, made on the phone from a few sine partials (decision 0051). They follow the handoff's
 * sound briefs (audio/sound-cues.csv): soft, brief, distinct from each other and from navigation or alarm tones,
 * and quieter than speech. Made, not recorded: no file to download, the same in every language, and exactly the
 * same samples every time. The optional "think" tick stays off.
 */
import type { SoundId } from './listen-script.ts';

interface Note {
  /** Start, in seconds */
  at: number;
  hz: number;
  /** Seconds to rise to full level: a rounded attack, never a click */
  attack: number;
  /** Seconds for the level to fall by 60 dB */
  decay: number;
  /** Relative level of the 1st, 2nd and 3rd partial */
  partials: [number, number, number];
}

interface Design {
  seconds: number;
  /** Peak level, well under the speech's */
  peak: number;
  notes: Note[];
  /** A dry knock under the tone: seconds of filtered noise at the start */
  knock?: number;
}

const DESIGNS: Record<SoundId, Design> = {
  // A soft two-note rise with a rounded attack, settled before the voice (350 ms)
  open: {
    seconds: 0.35,
    peak: 0.26,
    notes: [
      { at: 0, hz: 523.25, attack: 0.02, decay: 0.5, partials: [1, 0.18, 0.05] },
      { at: 0.12, hz: 783.99, attack: 0.025, decay: 0.55, partials: [1, 0.15, 0.04] }
    ]
  },
  // One warm muted pluck, clear even at low volume (160 ms)
  new: {
    seconds: 0.16,
    peak: 0.3,
    notes: [{ at: 0, hz: 440, attack: 0.004, decay: 0.2, partials: [1, 0.4, 0.12] }]
  },
  // A soft lower note, distinct from the new-expression pluck (180 ms)
  reveal: {
    seconds: 0.18,
    peak: 0.28,
    notes: [{ at: 0, hz: 293.66, attack: 0.012, decay: 0.3, partials: [1, 0.08, 0.22] }]
  },
  // A small dry wooden tap, subordinate to speech (110 ms)
  example: {
    seconds: 0.11,
    peak: 0.2,
    knock: 0.006,
    notes: [{ at: 0, hz: 1046.5, attack: 0.002, decay: 0.07, partials: [1, 0.25, 0.1] }]
  },
  // A gentle resolved two-note fall, never like an alarm or a direction (480 ms)
  finish: {
    seconds: 0.48,
    peak: 0.26,
    notes: [
      { at: 0, hz: 783.99, attack: 0.02, decay: 0.45, partials: [1, 0.15, 0.04] },
      { at: 0.16, hz: 523.25, attack: 0.03, decay: 0.75, partials: [1, 0.18, 0.05] }
    ]
  }
};

/** The samples of one sound, mono, at the session's sample rate */
export function synthesize(id: SoundId, sampleRate: number): Float32Array {
  const d = DESIGNS[id];
  const n = Math.round(d.seconds * sampleRate);
  const out = new Float32Array(n);
  for (const note of d.notes) {
    const from = Math.round(note.at * sampleRate);
    const k = Math.log(1000) / note.decay; // -60 dB after `decay` seconds
    for (let i = from; i < n; i++) {
      const t = (i - from) / sampleRate;
      const rise = t < note.attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / note.attack) : 1;
      const env = rise * Math.exp(-k * t);
      let v = 0;
      for (let h = 0; h < 3; h++) v += note.partials[h]! * Math.sin(2 * Math.PI * note.hz * (h + 1) * t);
      out[i]! += env * v;
    }
  }
  if (d.knock) {
    // Deterministic noise, smoothed into a dull knock
    let seed = 7;
    let smooth = 0;
    const len = Math.round(d.knock * sampleRate);
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      smooth = 0.6 * smooth + 0.4 * ((seed / 2147483647) * 2 - 1);
      out[i]! += smooth * 0.8 * (1 - i / len);
    }
  }
  // Rise over the first 2 ms and fade the last 20 ms to silence, then scale to the design's peak
  const head = Math.round(0.002 * sampleRate);
  for (let i = 0; i < head; i++) out[i]! *= i / head;
  const tail = Math.min(n, Math.round(0.02 * sampleRate));
  for (let i = 0; i < tail; i++) out[n - 1 - i]! *= i / tail;
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < n; i++) out[i]! *= d.peak / max;
  return out;
}
