#!/usr/bin/env node
/**
 * Renders the link preview image (decision 0047): a close-up of the real study card, front face (since decision
 * 0059 the back leaves the expression to the front), drawn by the app itself, on the app's accent colour. Card and colour come from the running app, so the image follows the card's
 * look; run this again whenever that look changes, and commit the PNG it writes.
 *
 *   npm run render:link-preview          (local Worker running: npm run dev)
 */
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { seedDemoHistory } from '../../tests/support/demo-history.ts';
import {
  PHONE,
  ROOT,
  chromiumLaunchOptions,
  heroText,
  quietPrompts,
  settled,
  signIn,
  uniqueEmail
} from '../../tests/support/fluent.ts';
import { LINK_PREVIEW } from '../release/link-preview.mjs';
import { loadSharp } from './sharp.mjs';

/** A real catalog card whose expression shows the level Fluent is for */
const TERM = 'in the same breath';
/** Wide enough for the expression on one line; under 700 tall the card takes its compact rhythm (short screens) */
const VIEWPORT = { width: 640, height: 640 };
/** Rendered at three times and scaled down, so text stays crisp */
const RENDER_SCALE = 3;
/** Accent shown above the card, in image pixels; the card runs off the bottom edge just after the expression's player */
const TOP = 40;
const BELOW_PLAYER_CSS = 22;
/** Colours in the PNG palette: the card has a handful, and 16 keep text edges smooth at a fraction of the size */
const COLOURS = 16;

const sharp = loadSharp();
const { width, height, source } = LINK_PREVIEW.image;

const browser = await chromium.launch(chromiumLaunchOptions());
const context = await browser.newContext({
  ...PHONE,
  viewport: VIEWPORT,
  deviceScaleFactor: RENDER_SCALE,
  colorScheme: 'light'
});
await quietPrompts(context);
const page = await context.newPage();
await signIn(page, uniqueEmail('link-preview'));
// The app may still be writing today's plan just after sign-in; seed again until the card leads it.
for (let attempt = 1; (await heroText(page)) !== TERM; attempt++) {
  if (attempt > 3) throw new Error(`"${TERM}" did not come up first; the study screen shows "${await heroText(page)}"`);
  await seedDemoHistory(page, { starTerm: TERM });
  await page.reload();
  await page.waitForSelector('article.card .hero');
}
await page.waitForSelector('article.card .player');
await settled(page);

const card = await page.evaluate(() => {
  const box = (el) => el.getBoundingClientRect();
  const c = box(document.querySelector('article.card'));
  return {
    x: c.x,
    y: c.y,
    width: c.width,
    playerBottom: box(document.querySelector('article.card .player')).bottom - c.y,
    radius: parseFloat(getComputedStyle(document.querySelector('article.card')).borderTopLeftRadius),
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  };
});
const shownCss = card.playerBottom + BELOW_PLAYER_CSS;
const shot = await page.screenshot({ clip: { x: card.x, y: card.y, width: card.width, height: shownCss } });
await browser.close();

// Scale the card so it fills the height below the accent strip, and centre it.
const scale = (height - TOP) / shownCss;
const cardWidth = Math.round(card.width * scale);
const cardHeight = height - TOP;
const radius = Math.round(card.radius * scale);
const corners = Buffer.from(
  // nosemgrep: javascript.lang.security.html-in-template-string -- a mask drawn from numbers computed here
  `<svg xmlns="http://www.w3.org/2000/svg" width="${cardWidth}" height="${cardHeight}"><rect width="${cardWidth}" height="${cardHeight + radius}" rx="${radius}"/></svg>`
);
const cardImage = await sharp(shot)
  .resize(cardWidth, cardHeight, { kernel: 'lanczos3' })
  .ensureAlpha()
  .composite([{ input: corners, blend: 'dest-in' }])
  .png()
  .toBuffer();
const flat = await sharp({ create: { width, height, channels: 3, background: card.accent } })
  .composite([{ input: cardImage, left: Math.round((width - cardWidth) / 2), top: TOP }])
  .png()
  .toBuffer();
const out = join(ROOT, source);
await sharp(flat)
  .png({ palette: true, colors: COLOURS, quality: 100, effort: 10, compressionLevel: 9, dither: 0.5 })
  .toFile(out);
console.log(`link preview: ${source}, ${width}x${height}, ${(statSync(out).size / 1000).toFixed(1)} KB`);
