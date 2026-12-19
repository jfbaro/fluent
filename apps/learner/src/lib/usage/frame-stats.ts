/**
 * Frame pacing from a list of frame intervals (decision 0295), the same estimate in the app and the browser reports.
 */
import type { FrameStats } from './usage.ts';

/** Use the same callback cadence estimate in the learner and the two browser reports (0295). */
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
