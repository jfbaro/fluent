/**
 * Smart download (decision 0226): how much room the phone can give recordings, and the background queue of the
 * forecast's cards, one card per turn.
 */
import type { AudioIndexShard } from '@fluent/shared/catalog';
import { SMART_CARDS, type WantItem } from '../lib/release/sw-protocol.ts';

const RESERVE_BYTES = 20_000_000;
const TARGET_BYTES = 500_000_000;

/** Shared by the storage estimate and a byte count of the verified cache. Keep a margin for metadata. */
export function smartRoom(estimate: StorageEstimate, storedBytes: number): number {
  const { usage, quota } = estimate;
  if (typeof usage !== 'number' || typeof quota !== 'number' || !Number.isFinite(usage + quota) || usage < 0) return 0;
  return Math.max(0, Math.min(TARGET_BYTES, quota) - Math.max(usage, storedBytes) - RESERVE_BYTES);
}

/** One card per turn in the background queue. Count shared recordings once. Only the verified index supplies URLs. */
export function* smartBatches(
  ids: string[],
  clips: AudioIndexShard['clips'],
  held: ReadonlyMap<string, { sha256: string }>,
  roomBytes: number
) {
  const seen = new Set<string>();
  for (const id of ids.slice(0, SMART_CARDS)) {
    if (typeof id !== 'string' || !Object.hasOwn(clips, id)) continue;
    const batch: WantItem[] = [];
    for (const [url, sha256, bytes] of Object.values(clips[id]!)) {
      if (seen.has(url) || held.get(url)?.sha256 === sha256) continue;
      seen.add(url);
      roomBytes -= bytes + Math.max(4096, Math.ceil(bytes / 10));
      if (roomBytes < 0) return;
      batch.push({ url, sha256, bytes });
    }
    if (batch.length) yield batch;
  }
}
