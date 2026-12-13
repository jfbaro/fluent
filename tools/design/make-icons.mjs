#!/usr/bin/env node
/**
 * Renders the PNG app icons from the SVG sources. Run once after changing the icon artwork.
 * Uses sharp (tools/design/sharp.mjs). The PNGs are committed, and so are the admin's copies written at the end.
 */
import { copyFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
// The admin shows the same icon from its own folder (it is served at fixed URLs under /admin).
const admin = resolve(dir, '../../../../admin/public');
for (const name of ['icon.svg', 'icon-192.png', 'icon-512.png']) copyFileSync(join(dir, name), join(admin, name));
console.log('icons written to', dir, 'and', admin);
