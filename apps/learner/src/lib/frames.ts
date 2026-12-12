/**
 * Frame pacing probe for usage statistics. While a swipe, a screen change or a library scroll is in
 * motion, a requestAnimationFrame loop records the time between frames. The refresh rate is estimated
 * from the fastest steady frames (60, 90 or 120 Hz); a frame counts as slow when it took at least one
 * and a half refresh intervals, and severe above 50 ms. This measures the main thread's frame
 * production, which is what a drag depends on; compositor-only animations can look smoother than this.
 */
import type { FrameKind } from '@fluent/shared/usage';
import { usage, type FrameStats } from './usage.ts';

const MAX_MS = 4000;
const running = new Map<FrameKind, () => void>();

export function summarize(deltas: number[]): FrameStats | null {
  if (deltas.length < 4) return null;
  const sorted = [...deltas].sort((a, b) => a - b);
  const fast = sorted[Math.floor(sorted.length * 0.2)]!;
  const hz: FrameStats['hz'] = fast < 9.5 ? 120 : fast < 13.5 ? 90 : 60;
  const interval = 1000 / hz;
  let slow = 0;
  let severe = 0;
  for (const d of deltas) {
    if (d > interval * 1.5) slow++;
    if (d > 50) severe++;
  }
  return { frames: deltas.length, slow, severe, worst: sorted[sorted.length - 1]!, hz };
}

/** Starts measuring; call the returned function when the motion ends. Measures nothing when statistics are off. */
export function frameProbe(kind: FrameKind): () => void {
  running.get(kind)?.();
  if (!usage.active || document.visibilityState !== 'visible') return () => undefined;
  const deltas: number[] = [];
  const started = performance.now();
  let last = 0;
  let raf = 0;
  let stopped = false;
  const tick = (t: number) => {
    if (last) deltas.push(t - last);
    last = t;
    raf = t - started < MAX_MS ? requestAnimationFrame(tick) : 0;
  };
  raf = requestAnimationFrame(tick);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    if (running.get(kind) === stop) running.delete(kind);
    // A tab switched to the background mid-motion pauses frames; that is not jank.
    if (document.visibilityState !== 'visible') return;
    const stats = summarize(deltas);
    if (stats) usage.frames(kind, stats);
  };
  running.set(kind, stop);
  return stop;
}
