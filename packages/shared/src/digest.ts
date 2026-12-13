/**
 * SHA-256 as lowercase hex, the digest every published object is named and checked by (decision 0039). One
 * implementation for the Worker, the service worker and the learner app: Web Crypto, available in all three.
 */
const encoder = new TextEncoder();

export async function sha256Hex(data: BufferSource | string): Promise<string> {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
