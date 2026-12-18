#!/usr/bin/env node
/** Render the four link images from Fluent’s tokens, icon and wordmark (0211). */
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { chromiumLaunchOptions } from '../../tests/support/fluent.ts';
import { LINK_PREVIEWS } from '../release/link-preview.mjs';
import { loadSharp } from './sharp.mjs';

const sharp = loadSharp();
const file = (path) => new URL(`../../${path}`, import.meta.url);
const base64 = (path) => readFileSync(file(path)).toString('base64');
const icon = base64('apps/learner/src/assets/icons/icon.svg');
const tokens = readFileSync(file('packages/shared/src/tokens.css'), 'utf8').replace(
  './fonts/inter-latin-opsz.woff2',
  `data:font/woff2;base64,${base64('packages/shared/src/fonts/inter-latin-opsz.woff2')}`
);
const scale = 2;
const { width, height } = LINK_PREVIEWS.en.image;
const browser = await chromium.launch(chromiumLaunchOptions());
try {
  const page = await browser.newPage({
    viewport: { width: width / scale, height: height / scale },
    deviceScaleFactor: scale,
    colorScheme: 'light'
  });
  // nosemgrep: javascript.lang.security.html-in-template-string -- only local CSS, font and icon bytes enter this offline build template. Copy uses textContent.
  await page.setContent(`
    <!doctype html><html data-theme="day"><meta charset="utf-8">
    <style>
      ${tokens}

      body { margin: 0; background: var(--accent); color: var(--accent-ink); font-family: 'Inter Variable', sans-serif;
        height: 100vh; display: grid; place-content: center; text-align: center; overflow: hidden; }
      body::before, body::after { content:''; position: fixed; z-index: -1; width: 50%; height: 60%;
        border-radius: var(--radius-surface); transform: rotate(-16deg); background: var(--accent-pressed);
        box-shadow: 0 0 0 var(--inset) var(--accent), 0 var(--pad) var(--accent-pressed);
        opacity: 0.6; }
      body::before { left: -32%; top: -43%; }
      body::after { right: -36%; bottom: -47%; transform: rotate(164deg); }
      header { display: flex; align-items: center; justify-content: center;
        font-size: var(--fs-title); font-weight: 700; letter-spacing: var(--track-list);
        padding-right: var(--inset); }
      img { width: var(--fs-display); }
      h1 { font-size: var(--fs-display); line-height: 1.06; font-weight: 685; letter-spacing: var(--track-small);
        margin: var(--pad) 0 var(--radius-control); white-space: pre; }
      p { font-size: var(--fs-title); font-weight: 480; white-space: nowrap; color: var(--accent-soft); margin: 0; letter-spacing: var(--track-list); }
    </style>
    <header><img alt="" src="data:image/svg+xml;base64,${icon}">Fluent</header>
    <h1></h1><p></p></html>`);
  for (const [language, copy] of Object.entries(LINK_PREVIEWS)) {
    await page.evaluate(
      async ({ language, copy }) => {
        document.documentElement.lang = language;
        document.querySelector('h1').textContent = copy.headline;
        document.querySelector('p').textContent = copy.audience;
        await document.fonts.ready;
        for (const element of document.querySelectorAll('h1, p')) {
          const box = element.getBoundingClientRect();
          if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight || element.scrollWidth > innerWidth)
            throw new Error(`Link preview overflows in ${language}`);
        }
      },
      { language, copy }
    );
    const png = await sharp(await page.screenshot())
      .png({ palette: true, colors: 16, effort: 10, compressionLevel: 9, dither: 0 })
      .toFile(fileURLToPath(file(copy.image.source)));
    console.log(`${copy.image.source}: ${png.width}×${png.height}, ${png.size} bytes`);
  }
} finally {
  await browser.close();
}
