/** Runs work when the main thread is idle (Safari has no requestIdleCallback, so it falls back to a short delay). */
export function whenIdle(work: () => void, timeout = 2000): void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(work, { timeout });
  else setTimeout(work, 200);
}
