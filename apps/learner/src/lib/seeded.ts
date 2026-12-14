/**
 * Randomness that a seed fixes: the same text always gives the same number, on every visit, release and device, and
 * close texts land far apart. New cards (decision 0082) and the order of missed cards (decision 0070) use it.
 */

/** A 32-bit hash of `text`: FNV-1a with MurmurHash3's final mix */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number from 0 up to (not including) 1 that `text` fixes */
export function seededUnit(text: string): number {
  return hash32(text) / 0x1_0000_0000;
}
