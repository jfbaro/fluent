// The app icon (decision 0064): each PNG is its SVG source as `npm run icons` renders it, at the size and with the
// background its platform needs, and the admin shows the same files.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadSharp } from './sharp.mjs';

const sharp = loadSharp();
const ICONS = new URL('../../apps/learner/src/assets/icons/', import.meta.url);
const ADMIN = new URL('../../apps/admin/public/', import.meta.url);
const TOKENS = readFileSync(new URL('../../packages/shared/src/tokens.css', import.meta.url), 'utf8').toLowerCase();
const file = (name, dir = ICONS) => readFileSync(new URL(name, dir));

/** name: [size, SVG source]; the touch icon is the standard drawing on a square, because iOS rounds it itself */
const PNGS = {
  'icon-192.png': [192, 'icon.svg'],
  'icon-512.png': [512, 'icon.svg'],
  'icon-maskable-512.png': [512, 'icon-maskable.svg'],
  'apple-touch-icon-180.png': [180, 'icon.svg']
};

/** RGBA bytes of an image at a size */
async function rgba(input, size) {
  return sharp(input).resize(size, size).ensureAlpha().raw().toBuffer();
}

/** Calls back with x, y and the offset of each pixel of a square image */
function eachPixel(size, fn) {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) fn(x, y, (y * size + x) * 4);
}

describe('app icon', () => {
  it('each PNG has the size its platform asks for', async () => {
    for (const [name, [size]] of Object.entries(PNGS)) {
      const { width, height, format } = await sharp(file(name)).metadata();
      expect([name, format, width, height]).toEqual([name, 'png', size, size]);
    }
  });

  it('the iPhone and maskable icons are opaque squares; the standard icons have rounded, see-through corners', async () => {
    for (const name of ['apple-touch-icon-180.png', 'icon-maskable-512.png'])
      expect([name, (await sharp(file(name)).stats()).isOpaque]).toEqual([name, true]);
    for (const name of ['icon-192.png', 'icon-512.png']) {
      const [size] = PNGS[name];
      const px = await rgba(file(name), size);
      expect([name, px[3], px[((size / 2) * size + size / 2) * 4 + 3]]).toEqual([name, 0, 255]);
    }
  });

  it('each PNG shows the drawing of its SVG source', async () => {
    for (const [name, [size, source]] of Object.entries(PNGS)) {
      const [png, svg] = [await rgba(file(name), size), await rgba(file(source), size)];
      // Corners are left out: the touch icon is square where its source is rounded.
      const corner = size * 0.25;
      let worst = 0;
      eachPixel(size, (x, y, i) => {
        if (Math.min(x, size - 1 - x) < corner && Math.min(y, size - 1 - y) < corner) return;
        for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(png[i + c] - svg[i + c]));
      });
      expect([name, worst <= 8]).toEqual([name, true]);
    }
  });

  it('the maskable drawing stays inside the safe circle Android keeps under every mask', async () => {
    const size = 512;
    const px = await rgba(file('icon-maskable-512.png'), size);
    const [r, g, b] = [px[0], px[1], px[2]];
    let farthest = 0;
    eachPixel(size, (x, y, i) => {
      if (Math.max(Math.abs(px[i] - r), Math.abs(px[i + 1] - g), Math.abs(px[i + 2] - b)) > 6)
        farthest = Math.max(farthest, Math.hypot(x - (size - 1) / 2, y - (size - 1) / 2));
    });
    expect(farthest).toBeGreaterThan(0);
    expect(farthest).toBeLessThanOrEqual(size * 0.4);
  });

  it('the SVGs use the design tokens only and load nothing', () => {
    for (const name of ['icon.svg', 'icon-maskable.svg']) {
      const svg = file(name).toString();
      expect(svg).not.toMatch(/href|<image|<text|font|url\(|gradient/i);
      for (const [color] of svg.matchAll(/#[0-9a-f]{6}/gi))
        expect([name, TOKENS.includes(color.toLowerCase())]).toEqual([name, true]);
    }
  });

  it('the admin shows the same icon files', () => {
    for (const name of ['icon.svg', 'icon-192.png', 'icon-512.png'])
      expect([name, file(name, ADMIN).equals(file(name))]).toEqual([name, true]);
  });
});
