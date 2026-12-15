#!/usr/bin/env node
/**
 * Renders the PNG app icons from the SVG sources, and the iPhone launch images around the icon. Run once after
 * changing the icon artwork.
 * Uses sharp (tools/design/sharp.mjs). The PNGs are committed, and so are the admin's copies written at the end.
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAUNCH_ICON_PT, LAUNCH_SCREENS, LAUNCH_THEMES, launchFile } from './launch-screens.mjs';
import { loadSharp } from './sharp.mjs';

const sharp = loadSharp();
const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/learner/src/assets/icons');
const icon = readFileSync(join(dir, 'icon.svg'));
const maskable = readFileSync(join(dir, 'icon-maskable.svg'));
const flat = Buffer.from(icon.toString().replace('rx="112"', 'rx="0"'));
await sharp(icon).resize(192, 192).png().toFile(join(dir, 'icon-192.png'));
await sharp(icon).resize(512, 512).png().toFile(join(dir, 'icon-512.png'));
await sharp(maskable).resize(512, 512).png().toFile(join(dir, 'icon-maskable-512.png'));
// iOS applies its own rounded mask, so the touch icon is a full square.
await sharp(flat).resize(180, 180).png().toFile(join(dir, 'apple-touch-icon-180.png'));
// Listen's picture on the lock screen (decision 0102): a full square too, large enough for the biggest iPhone, in a
// few colours so it stays small (about 12 KB).
await sharp(flat, { density: (72 * 1024) / 512 })
  .resize(1024, 1024)
  .png({ compressionLevel: 9, palette: true, colours: 64, effort: 10 })
  .toFile(join(dir, 'listen-artwork-1024.png'));
// The admin shows the same icon from its own folder (it is served at fixed URLs under /admin).
const admin = resolve(dir, '../../../../admin/public');
for (const name of ['icon.svg', 'icon-192.png', 'icon-512.png']) copyFileSync(join(dir, name), join(admin, name));
// The iPhone launch images (decision 0087): the icon in the middle of the page colour, one per screen size and look.
const launch = resolve(dir, '../launch');
mkdirSync(launch, { recursive: true });
for (const screen of LAUNCH_SCREENS) {
  const side = LAUNCH_ICON_PT * screen.scale;
  const mark = await sharp(icon, { density: (72 * side) / 512 })
    .resize(side, side)
    .png()
    .toBuffer();
  for (const [theme, { page }] of Object.entries(LAUNCH_THEMES))
    await sharp({
      create: {
        width: screen.width * screen.scale,
        height: screen.height * screen.scale,
        channels: 3,
        background: page
      }
    })
      .composite([{ input: mark, gravity: 'centre' }])
      .png({ compressionLevel: 9, palette: true, colours: 64, effort: 10 })
      .toFile(join(launch, launchFile(screen, theme)));
}
console.log('icons written to', dir, 'and', admin, 'and launch images to', launch);
