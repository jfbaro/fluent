/**
 * How many background downloads (updates and Download library) the service worker runs at once (decision 0250).
 *
 * Over HTTP/2 and HTTP/3 they all share one connection. A recording is small, so its time is almost all the wait for
 * the Worker to answer, about 0.2 s from São Paulo, and the more run at once, the sooner a library is in. With the
 * São Paulo timings in `npm run test:network`, 9,696 recordings took 126 s with 16 at once, 71 s with 32 and 41 s with
 * 64 (four at a time, before, took 13 minutes). The window starts there, at the most. A download that fails or crawls says the network carries less than is being asked of it, so the window
 * halves, down to a few; each download that arrives in good time lets it grow back by one. That is how TCP finds what
 * a network carries, and it keeps a slow network from queueing so much that the card on screen waits behind it.
 */

export const BACKGROUND_DOWNLOADS = { most: 64, fewest: 4 } as const;

/** A single recording taking this long, together with the others, means the network is overloaded */
export const CRAWLING_MS = 15_000;

export type DownloadOutcome = 'arrived' | 'failed';

/** The window after one download's outcome */
export function nextWindow(current: number, outcome: DownloadOutcome, elapsedMs: number): number {
  if (outcome === 'failed' || elapsedMs > CRAWLING_MS)
    return Math.max(BACKGROUND_DOWNLOADS.fewest, Math.floor(current / 2));
  return Math.min(BACKGROUND_DOWNLOADS.most, current + 1);
}
