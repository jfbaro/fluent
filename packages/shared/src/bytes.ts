/**
 * Bytes as text and back: hex for digests and tokens, base64 for stored envelopes, base64url for JWTs and Web
 * Push keys. One copy for the Worker, the service worker and both apps. Works on inputs of any length.
 */

type Bytes = ArrayBuffer | Uint8Array;

const view = (bytes: Bytes) => (bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));

export function toHex(bytes: Bytes): string {
  let out = '';
  for (const b of view(bytes)) out += b.toString(16).padStart(2, '0');
  return out;
}

export function toBase64(bytes: Bytes): string {
  let bin = '';
  for (const b of view(bytes)) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function toBase64Url(bytes: Bytes): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Accepts base64url with or without padding, and spaces or line breaks from a pasted key */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  return fromBase64(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}
