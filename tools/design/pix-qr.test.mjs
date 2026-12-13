import { readFileSync } from 'node:fs';
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { SUPPORT } from '../../apps/learner/src/lib/support.ts';
import { crc16, PIX_QR, PIX_RECEIVER, pixPayload, pixQrSvg } from './pix-qr.mjs';

/** What a camera sees: the SVG's runs of black, drawn at 4 pixels a module on white */
function photograph(svg) {
  const side = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)[1]);
  const scale = 4;
  const width = side * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const [, x, y, run] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let py = Number(y) * scale; py < (Number(y) + 1) * scale; py++) {
      for (let px = Number(x) * scale; px < (Number(x) + Number(run)) * scale; px++) {
        pixels.fill(0, (py * width + px) * 4, (py * width + px) * 4 + 3);
      }
    }
  }
  return { pixels, width };
}

describe('Pix QR code', () => {
  it('ends the BR Code with CRC-16/CCITT-FALSE', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('builds the static BR Code of the Banco Central manual’s example', () => {
    expect(pixPayload({ key: '123e4567-e12b-12d1-a456-426655440000', name: 'Fulano de Tal', city: 'BRASILIA' })).toBe(
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D'
    );
  });

  it('refuses a missing key and a name or city too long or not in plain letters', () => {
    expect(() => pixPayload({ key: '', name: 'Jean', city: 'BRASIL' })).toThrow();
    expect(() => pixPayload({ key: 'k', name: 'x'.repeat(26), city: 'BRASIL' })).toThrow();
    expect(() => pixPayload({ key: 'k', name: 'Jean', city: 'São Paulo' })).toThrow();
  });

  it('the drawing in the app is the one for the Pix key in support.ts (npm run render:pix-qr redraws it)', () => {
    expect(readFileSync(PIX_QR, 'utf8')).toBe(pixQrSvg());
  });

  it('a camera reads the drawing as the BR Code for that key, with no amount', () => {
    const { pixels, width } = photograph(readFileSync(PIX_QR, 'utf8'));
    const read = jsQR(pixels, width, width)?.data;
    expect(read).toBe(pixPayload({ key: SUPPORT.pixKey, ...PIX_RECEIVER }));
    expect(read).toContain(`0136${SUPPORT.pixKey}`);
    expect(read, 'reais, then Brazil: no amount field (54) between them').toContain('53039865802BR');
  });
});
