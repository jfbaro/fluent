// The app icon (decision 0067): each PNG is its SVG source as `npm run icons` renders it, at the size and with the
// background its platform needs, and the admin shows the same files.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INSTALL_SCREENSHOTS, INSTALL_SCREENSHOT_SIZE } from './install-screenshots.mjs';
import { LAUNCH_ICON_PT, LAUNCH_SCREENS, LAUNCH_THEMES, launchFile, launchMedia } from './launch-screens.mjs';
import { loadSharp } from './sharp.mjs';

const sharp = loadSharp();
const ICONS = new URL('../../apps/learner/src/assets/icons/', import.meta.url);
const ADMIN = new URL('../../apps/admin/public/', import.meta.url);
const TOKENS = readFileSync(new URL('../../packages/shared/src/tokens.css', import.meta.url), 'utf8').toLowerCase();
const LAUNCH = new URL('../../apps/learner/src/assets/launch/', import.meta.url);
const file = (name, dir = ICONS) => readFileSync(new URL(name, dir));

/**
 * name: [size, SVG source]; the touch icon and Listen's lock screen picture are the standard drawing on a square,
 * because iOS rounds them itself (decision 0102)
 */
const PNGS = {
  'icon-192.png': [192, 'icon.svg'],
  'icon-512.png': [512, 'icon.svg'],
  'icon-maskable-512.png': [512, 'icon-maskable.svg'],
  'apple-touch-icon-180.png': [180, 'icon.svg'],
  'listen-artwork-1024.png': [1024, 'icon.svg']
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

  it('the iPhone, maskable and lock screen icons are opaque squares; the standard icons have rounded, see-through corners', async () => {
    for (const name of ['apple-touch-icon-180.png', 'icon-maskable-512.png', 'listen-artwork-1024.png'])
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

describe('iPhone launch images (decision 0087)', () => {
  const hex = (px, i) => '#' + [px[i], px[i + 1], px[i + 2]].map((c) => c.toString(16).padStart(2, '0')).join('');

  it('each look uses the page colour of the design tokens', () => {
    for (const { page } of Object.values(LAUNCH_THEMES))
      expect([page, TOKENS.includes(`--page: ${page}`)]).toEqual([page, true]);
  });

  it('one image per screen size and look, at the size of the screen, the icon in the middle of the page colour', async () => {
    for (const screen of LAUNCH_SCREENS) {
      const [width, height] = [screen.width * screen.scale, screen.height * screen.scale];
      for (const [theme, { page }] of Object.entries(LAUNCH_THEMES)) {
        const name = launchFile(screen, theme);
        const { data, info } = await sharp(file(name, LAUNCH))
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        expect([name, info.width, info.height]).toEqual([name, width, height]);
        // The corners and the middle of each edge are the page colour; along the middle row and column the icon
        // spans LAUNCH_ICON_PT points, centred.
        const at = (x, y) => hex(data, (y * width + x) * 3);
        const [cx, cy] = [width >> 1, height >> 1];
        for (const [x, y] of [
          [0, 0],
          [width - 1, 0],
          [0, height - 1],
          [width - 1, height - 1],
          [cx, 0],
          [0, cy]
        ])
          expect([name, x, y, at(x, y)]).toEqual([name, x, y, page]);
        const row = [...Array(width).keys()].filter((x) => at(x, cy) !== page);
        const col = [...Array(height).keys()].filter((y) => at(cx, y) !== page);
        const [left, right, top, bottom] = [row[0], row.at(-1), col[0], col.at(-1)];
        const side = LAUNCH_ICON_PT * screen.scale;
        const near = (a, b) => Math.abs(a - b) <= screen.scale * 2;
        expect([name, near(right - left + 1, side), near(bottom - top + 1, side)]).toEqual([name, true, true]);
        expect([name, near(left + right, width - 1), near(top + bottom, height - 1)]).toEqual([name, true, true]);
      }
    }
  }, 60_000);

  it('Safari picks each image only on its own screen, in portrait, in its look', () => {
    const queries = LAUNCH_SCREENS.flatMap((screen) => Object.keys(LAUNCH_THEMES).map((t) => launchMedia(screen, t)));
    expect(new Set(queries).size).toBe(queries.length);
    expect(launchMedia({ width: 393, height: 852, scale: 3 }, 'night')).toBe(
      'screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and ' +
        '(orientation: portrait) and (prefers-color-scheme: dark)'
    );
  });
});

describe('install manifest screenshots (decision 0091)', () => {
  const SHOTS = new URL('../../apps/learner/src/assets/install/', import.meta.url);

  it('are phone screens of one size, within what Chrome accepts for its larger install sheet', async () => {
    const { width, height } = INSTALL_SCREENSHOT_SIZE;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(320);
    expect(Math.max(width, height)).toBeLessThanOrEqual(3840);
    expect(height / width).toBeLessThanOrEqual(2.3);
    expect(INSTALL_SCREENSHOTS.length).toBeGreaterThanOrEqual(1);
    expect(INSTALL_SCREENSHOTS.length).toBeLessThanOrEqual(8);
    for (const { file: name, label } of INSTALL_SCREENSHOTS) {
      expect(await sharp(file(name, SHOTS)).metadata(), name).toMatchObject({ format: 'png', width, height });
      expect(label.length, name).toBeGreaterThan(10);
    }
  });
});
