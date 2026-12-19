/** Keep one pointer on screen from touch-down through release. Split the samples, never the gesture. */
export async function studyDrag(page, i, measure, nextCard, pace = false) {
  const box = await page.locator('article.card').boundingBox();
  if (!box) throw new Error('Study card is missing');
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.3;
  const dx = box.width * (i % 2 ? 0.43 : -0.43);
  await page.mouse.move(x, y);
  await page.mouse.down();
  let held = true;
  try {
    await measure(`drag only (card follows finger) #${i + 1}`, async () => {
      for (let step = 1; step <= 30; step++) {
        // WebKit can deliver all 30 synthetic moves before the first paint.
        if (pace) await page.evaluate(() => new Promise(requestAnimationFrame));
        await page.mouse.move(x + (dx * step) / 30, y);
      }
    });
    await measure(`release to next card at rest #${i + 1}`, async () => {
      await page.mouse.up();
      held = false;
      await nextCard();
    });
  } finally {
    if (held) await page.mouse.up();
  }
}
