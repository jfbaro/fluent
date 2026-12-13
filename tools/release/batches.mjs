/**
 * How the publish tool splits its work. A check of which objects R2 already has takes at most this many objects,
 * the Worker's LIMITS.maxObjectsPerCheck in packages/shared/src/release.ts (a test keeps the two equal).
 */
export const CHECK_BATCH = 500;

/** The list in consecutive batches of at most `size` items */
export function inBatches(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
