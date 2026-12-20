/** A browser may withhold the estimate. Cache Storage still has the final say. */
export function libraryFits(bytes: number, { quota, usage }: StorageEstimate): boolean {
  return !quota || usage === undefined || quota - usage >= bytes + Math.max(20_000_000, bytes / 10);
}

/** At most this many library files in flight. Each waits ~0.15 to 0.4 s for storage far from the phone (0350). */
export const MAX_WIDTH = 128;

/** Library packs in flight: each holds about a megabyte, kept in memory until its recordings are stored (0351). */
export const PACKS_AT_ONCE = 16;

/**
 * Keeps a window of files in flight and starts the next file as soon as one ends, so one slow file never holds the
 * others back (decision 0350). The window starts small, doubles up to maxWidth after each window of files that arrives
 * within 15 seconds and halves after one that does not (0303). Only the files in the window enter the shared priority queue.
 * No new file starts once one fails; the answer waits for the files already under way.
 */
export function transfer<T>(
  files: T[],
  send: (file: T) => Promise<boolean>,
  maxWidth = MAX_WIDTH,
  now = Date.now
): Promise<boolean> {
  return new Promise((resolve) => {
    let width = Math.min(4, maxWidth);
    let next = 0;
    let running = 0;
    let failed = false;
    let windowStart = now();
    let windowLeft = width;
    const settle = (ok: boolean) => {
      running--;
      if (!ok) failed = true;
      else if (--windowLeft <= 0) {
        width = now() - windowStart > 15000 ? Math.max(4, width / 2) : Math.min(maxWidth, width * 2);
        windowStart = now();
        windowLeft = width;
      }
      if (running === 0 && (failed || next >= files.length)) resolve(!failed);
      else fill();
    };
    const fill = () => {
      while (!failed && running < width && next < files.length) {
        running++;
        send(files[next++]!).then(settle, () => settle(false));
      }
    };
    if (files.length) fill();
    else resolve(true);
  });
}
