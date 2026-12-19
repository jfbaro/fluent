import { describe, expect, it } from 'vitest';
import { fromBase64, fromBase64Url, toBase64, toBase64Url, toHex } from './bytes.ts';

describe('bytes as text', () => {
  const bytes = new Uint8Array([0, 1, 15, 16, 250, 251, 255]);

  it('writes hex with two lowercase digits per byte', () => {
    expect(toHex(bytes)).toBe('00010f10fafbff');
    expect(toHex(bytes.buffer)).toBe('00010f10fafbff');
  });

  it('turns base64 and base64url back into the same bytes', () => {
    expect(toBase64(bytes)).toBe('AAEPEPr7/w==');
    expect(toBase64Url(bytes)).toBe('AAEPEPr7_w');
    expect([...fromBase64('AAEPEPr7/w==')]).toEqual([...bytes]);
    expect([...fromBase64Url('AAEPEPr7_w')]).toEqual([...bytes]);
    expect([...fromBase64Url('AAEP EPr7\n_w==')]).toEqual([...bytes]);
  });

  it('handles more bytes than a function call can take as arguments', () => {
    const large = new Uint8Array(300_000).map((_, i) => i % 256);
    expect(fromBase64(toBase64(large))).toEqual(large);
  });
});
