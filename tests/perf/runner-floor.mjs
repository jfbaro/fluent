/**
 * What this runner can do at best (decision 0560). The frame measurement of frame-timing.mjs on a page with nothing of
 * Fluent in it: one card with the app's own shadow flying across the screen, and a long plain list scrolled by script.
 * A row of the app is read against these two. Playwright's WebKit on a Linux runner draws in software, and there an
 * empty page already loses frames to a shadow, so a low row of the app is not the app's until it is lower than its floor.
 */
import { wait } from '../support/fluent.ts';

const ROWS = 3000;

export const floorPage = (shadow) => `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html, body { margin: 0; height: 100%; background: #eef0f5; font: 16px system-ui; }
  #card { position: absolute; left: 20px; top: 100px; width: 350px; height: 520px; box-sizing: border-box;
    padding: 24px; border-radius: 24px; background: #fff; box-shadow: ${shadow}; font-size: 20px; }
  #list { position: absolute; inset: 60px 0 0; overflow-y: auto; background: #fff; }
  ul { list-style: none; margin: 0; padding: 0 20px; }
  li { contain: layout paint; min-height: 92px; box-sizing: border-box; padding: 16px 0; border-bottom: 1px solid #ddd; }
  #list, #card { display: none; }
  body[data-show="card"] #card, body[data-show="list"] #list { display: block; }
</style>
<body>
  <div id="card">A blank card with the shadow of the study card.</div>
  <div id="list"><ul>${Array.from({ length: ROWS }, (_, i) => `<li><b>expression ${i}</b><br />a meaning on a second line</li>`).join('')}</ul></div>
</body>`;

/** The app's own shadow, as the page it measures sees it */
export const appShadow = (page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--surface-shadow').trim() || 'none');

/** The card flies off three times, the way the study card leaves: translate and a little tilt, 300 ms */
export async function flyCard(page) {
  await page.evaluate(() => (document.body.dataset.show = 'card'));
  await wait(300);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(async () => {
      const flight = document
        .getElementById('card')
        .animate(
          [{ transform: 'translate3d(0, 0, 0) rotate(0deg)' }, { transform: 'translate3d(450px, 0, 0) rotate(7deg)' }],
          { duration: 300, easing: 'ease-in', fill: 'forwards' }
        );
      await flight.finished;
      flight.cancel();
    });
    await wait(150);
  }
}

/** Twenty scripted steps of 260 px, as the Library row does, over a list with every row in the page */
export async function scrollList(page) {
  await page.evaluate(() => (document.body.dataset.show = 'list'));
  await wait(300);
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => document.getElementById('list').scrollBy(0, 260));
    await wait(16);
  }
  await wait(300);
}
