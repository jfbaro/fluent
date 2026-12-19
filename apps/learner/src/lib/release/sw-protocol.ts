/** Messages between learner pages and the service worker. Versioned and validated on both sides. */

export const SW_PROTOCOL = 1;
/** Maximum number of study cards to prepare in idle time (0226). */
export const SMART_CARDS = 200;

/** The Cache Storage cache of verified immutable objects. Pages only read it, to know what is already on the phone. */
export const ASSET_CACHE = 'fluent-assets-v1';

export interface WantItem {
  url: string;
  sha256: string;
  bytes: number;
}

export type BulkState = 'idle' | 'running' | 'paused' | 'waiting-wifi' | 'offline' | 'space' | 'complete';

/**
 * What a newer release that is not ready yet waits for (decision 0106): its download (in progress, or tried again at
 * the next check), a sign-in (the Worker refused it: this phone's session has ended) or room on the phone.
 */
export type UpdateWait = 'download' | 'sign-in' | 'space';

export interface SwStatus {
  protocol: number;
  /** Generation of the committed release served on navigation, 0 before setup */
  activeGeneration: number;
  /** A newer release is staged and verified, and applies at the next launch */
  updateReady: boolean;
  /** A newer release was found and is not ready yet; null when there is none. A worker older than 0106 leaves it out. */
  updateWaitsFor?: UpdateWait | null;
  /** Required app and text resources verified locally */
  offlineReady: boolean;
  verifiedBytes: number;
  totalBytes: number;
  bulk: BulkState;
  bulkRetryAt?: number;
}

export type PageMessage =
  | { type: 'status' }
  | { type: 'setup' }
  | { type: 'check-update' }
  /** Look for a new release unless the worker looked a moment ago: the app came back to the front or online */
  | { type: 'discover' }
  | { type: 'booted' }
  | { type: 'want'; items: WantItem[]; priority: 0 | 1 | 2 }
  | { type: 'smart'; ids: string[]; allowCellular: boolean }
  | { type: 'bulk'; action: 'start' | 'pause'; allowCellular: boolean }
  /** Words of the study reminder notification, in the interface language (decision 0024) */
  | { type: 'reminder-copy'; title: string; body: string };

export type WorkerMessage = { type: 'status'; status: SwStatus } | { type: 'error'; message: string };
