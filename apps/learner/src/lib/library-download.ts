/**
 * Download library (cache-offline-release-spec.md 9.1): the learner's choice to keep every card's recordings on the
 * phone. The service worker does the downloading; this module starts, pauses and resumes it for the screens and the
 * app (decision 0250).
 */
import { settings } from './settings.svelte.ts';
import { sw } from './sw-client.svelte.ts';

/** Room kept free beyond the recordings themselves: the greater of 20 MB or a tenth of them (spec 10.1) */
export function roomNeeded(missingBytes: number): number {
  return missingBytes + Math.max(20_000_000, missingBytes / 10);
}

/**
 * How many bytes the phone is short of for the rest of the library, or 0 when there is room. A browser that cannot
 * tell gets 0: the estimate is only an estimate, and a write that succeeds is the proof (spec 10.1).
 */
export async function bytesShort(missingBytes: number, storage: StorageManager | undefined): Promise<number> {
  try {
    const { quota, usage } = (await storage?.estimate?.()) ?? {};
    if (!quota || usage === undefined) return 0;
    return Math.max(0, Math.ceil(roomNeeded(missingBytes) - (quota - usage)));
  } catch {
    return 0;
  }
}

const bulk = (action: 'start' | 'pause') =>
  sw.request({ type: 'bulk', action, allowCellular: settings.prefs.bulkOnMobileData });

/**
 * Starts Download library when the phone has room for the rest of it, and asks the browser to keep Fluent's storage
 * when space runs low. Returns the bytes the phone is short of, 0 when it started.
 */
export async function startLibraryDownload(missingBytes: number): Promise<number> {
  const short = await bytesShort(missingBytes, navigator.storage);
  if (short > 0) return short;
  await settings.set('downloadAll', true);
  void sw.persist();
  await bulk('start');
  return 0;
}

export async function pauseLibraryDownload(): Promise<void> {
  await settings.set('downloadAll', false);
  await bulk('pause');
}

/**
 * A download the learner started and did not pause goes on by itself at the next launch and when the phone is back
 * online (spec 9.4). The worker takes only what is not on the phone yet.
 */
export function resumeLibraryDownload(): void {
  if (settings.prefs.downloadAll) void bulk('start');
}
