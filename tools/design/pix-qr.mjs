#!/usr/bin/env node
/**
 * The Pix QR code in Settings › Support Fluent (decisions 0013 and 0080). Pix is Brazil's instant payment system. A
 * static BR Code carries the receiver's key, name and city and no amount, so the payer types what they want to give.
 * The code is drawn here, once, as an SVG beside the app's other images: the app ships no QR library and asks no
 * outside service. pix-qr.test.mjs fails when the file no longer matches the key in apps/learner/src/lib/support.ts.
 *
 *   npm run render:pix-qr
 */
import { realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode } from 'uqr';
import { SUPPORT } from '../../apps/learner/src/lib/support.ts';

const self = fileURLToPath(import.meta.url);

/** Where the app takes the drawing from */
export const PIX_QR = join(resolve(dirname(self), '../..'), 'apps/learner/src/assets/pix-qr.svg');

/**
 * Name and city written in the code. Banks show the name registered with the key, not these; the BR Code still
 * requires both, in plain letters, at most 25 and 15 of them.
 */
export const PIX_RECEIVER = { name: 'Jean Baro', city: 'SAO PAULO' };

/** Modules of white around the code, as the QR standard asks */
const QUIET_ZONE = 4;

/** One field of the BR Code: its id, its length in two digits, its value */
const field = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;

/** CRC-16/CCITT-FALSE (polynomial 0x1021, starting at 0xFFFF) in four upper-case hex digits, as the BR Code ends */
export function crc16(text) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * A static Pix BR Code (Banco Central do Brasil, Manual de Padrões para Iniciação do Pix): payload format 01, the Pix
 * key, no category, reais, Brazil, the receiver's name and city, no transaction id (***), then the CRC.
 */
export function pixPayload({ key, name, city }) {
  const plain = /^[\x20-\x7e]+$/;
  if (!key || key.length > 77 || !plain.test(key)) throw new Error(`Not a Pix key: ${key}`);
  if (name.length > 25 || !plain.test(name)) throw new Error(`The name must be 1 to 25 plain letters: ${name}`);
  if (city.length > 15 || !plain.test(city)) throw new Error(`The city must be 1 to 15 plain letters: ${city}`);
  const body =
    field('00', '01') +
    field('26', field('00', 'br.gov.bcb.pix') + field('01', key)) +
    field('52', '0000') +
    field('53', '986') +
    field('58', 'BR') +
    field('59', name) +
    field('60', city) +
    field('62', field('05', '***')) +
    '6304';
  return body + crc16(body);
}

/** The QR code of a text as a small SVG: black on white, with its quiet zone, one path of horizontal runs */
export function qrSvg(text) {
  const { data } = encode(text, { ecc: 'M', border: 0 });
  const side = data.length + 2 * QUIET_ZONE;
  let d = '';
  data.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const start = x;
      while (row[x + 1]) x++;
      const run = x - start + 1;
      d += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
    }
  });
  // nosemgrep: javascript.lang.security.html-in-template-string -- only numbers go in
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges">`;
  // nosemgrep: javascript.lang.security.html-in-template-string -- only numbers and the letters M, h, v and z go in
  return `${open}<rect width="${side}" height="${side}" fill="#fff"/><path fill="#000" d="${d}"/></svg>\n`;
}

/** The drawing for the Pix key in support.ts */
export const pixQrSvg = () => qrSvg(pixPayload({ key: SUPPORT.pixKey, ...PIX_RECEIVER }));

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(self)) {
  writeFileSync(PIX_QR, pixQrSvg());
  console.log(`Pix QR code: ${PIX_QR}`);
}
