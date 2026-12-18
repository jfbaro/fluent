/**
 * Link previews (decision 0047): what WhatsApp, LinkedIn, iMessage, Slack and the rest show when someone shares
 * Fluent's address. Preview services read the page without running it, so these tests do the same.
 */
import { BASE } from '../support/fluent.ts';
import { expect, test } from './fixtures.ts';

const ORIGIN = new URL(BASE).origin;

/** The content of one head tag, the way a preview service reads it */
function tag(html: string, key: string): string | undefined {
  return new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1];
}

test('a shared link shows a title, a description and the benefit of using Fluent', async ({ request }) => {
  const res = await request.get('/', { headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(tag(html, 'og:title')).toMatch(/^Fluent: /);
  expect(tag(html, 'og:description')).toBeTruthy();
  expect(tag(html, 'og:description')).toBe(tag(html, 'description'));
  expect(tag(html, 'og:url')).toBe(`${ORIGIN}/?lang=en`);
  expect(tag(html, 'twitter:card')).toBe('summary_large_image');
  expect(tag(html, 'og:image:alt')).toContain('Advanced English for fluent speakers.');
  expect(tag(html, 'robots')).toBe('noindex');

  const imageUrl = tag(html, 'og:image')!;
  expect(imageUrl.startsWith(`${ORIGIN}/assets/link-preview.`)).toBe(true);
  const image = await request.get(imageUrl);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe(tag(html, 'og:image:type'));
  expect(image.headers()['cache-control']).toContain('immutable');
  const png = await image.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
    Number(tag(html, 'og:image:width')),
    Number(tag(html, 'og:image:height'))
  ]);
});

test('robots.txt lets preview services read the page and its image, and nothing else', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Allow: /assets/link-preview.');
  expect(robots).toContain('Disallow: /api/');
  expect(robots).not.toMatch(/^Disallow: \/$/m);
});

test('the phone never downloads the preview image', async ({ learner }) => {
  const urls = await learner.page.evaluate(async () => {
    const manifestUrl = document.querySelector<HTMLMetaElement>('meta[name="fluent-release-manifest"]')!.content;
    const manifest = await (await fetch(manifestUrl)).json();
    return manifest.assets.map((a: { url: string }) => a.url);
  });
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.filter((url: string) => url.includes('link-preview'))).toEqual([]);
});

test('the shared title and image follow the browser language (R229)', { tag: '@regression' }, async ({ request }) => {
  const images = new Set<string>();
  for (const [language, locale, title, headline] of [
    ['pt-BR', 'pt_BR', 'mais de 3 mil palavras e expressões', 'Inglês avançado para quem já fala muito bem.'],
    ['es', 'es_ES', 'más de 3000 palabras y expresiones', 'Inglés avanzado para quienes ya lo hablan muy bien.'],
    ['fr', 'fr_FR', 'plus de 3 000 mots et expressions', 'Anglais avancé pour ceux qui le parlent déjà très bien.'],
    ['en', 'en_US', 'over 3,000 words and expressions', 'Advanced English for fluent speakers.']
  ] as const) {
    const url = `${ORIGIN}/?lang=${language}`;
    const response = await request.get(url, { headers: { 'Accept-Language': 'de-DE,en;q=0.8' } });
    const html = await response.text();
    expect(tag(html, 'og:locale')).toBe(locale);
    expect(tag(html, 'og:url')).toBe(url);
    expect(tag(html, 'og:title')).toContain(title);
    expect(tag(html, 'og:image:alt')).toContain(headline);
    expect(tag(html, 'og:description')).toBe(tag(html, 'description'));
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    const image = tag(html, 'og:image')!;
    expect((await request.get(image)).status()).toBe(200);
    images.add(image);
  }
  expect(images.size).toBe(4);
});

test('a pasted address follows the request language and never reuses a different translation', async ({ request }) => {
  const first = await request.get('/', { headers: { 'Accept-Language': 'es;q=0.1,fr-CA;q=0.9' } });
  expect(tag(await first.text(), 'og:locale')).toBe('fr_FR');
  expect(first.headers().vary).toMatch(/Accept-Language/i);
  const next = await request.get('/', {
    headers: { 'Accept-Language': 'pt-PT', 'If-None-Match': first.headers().etag! }
  });
  expect(next.status()).toBe(200);
  expect(tag(await next.text(), 'og:locale')).toBe('pt_BR');
  const unknown = await request.get('/?lang=unsupported', { headers: { 'Accept-Language': 'fr;q=0,ja' } });
  expect(tag(await unknown.text(), 'og:locale')).toBe('en_US');
});

test('opening a shared link keeps the reader’s language', async ({ page }) => {
  await page.goto('/?lang=fr');
  await expect(page.getByRole('button', { name: /^(Get started|Continue in .+)$/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test.describe('moving an installed copy (0225)', () => {
  test.use({ serviceWorkers: 'block' });

  test('the old address keeps the first card and offers a safe route to a backup', async ({ learner: { page } }) => {
    const address = 'https://staging.fluent.barolab.dev';
    const move = page.getByRole('dialog', { name: 'Fluent has moved' });
    await expect(move).toHaveCount(0);
    await page.route(ORIGIN + '/', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: (await response.text()).replace(
          'name="fluent-moved" content=""',
          `name="fluent-moved" content="${address}"`
        )
      });
    });
    await page.goto('/');
    await expect(move).toBeVisible();
    await expect(page.locator('article.card').first()).toBeVisible();
    await expect(move.getByRole('link')).toHaveAttribute('href', address);
    await expect(move.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer');
    await move.getByRole('button', { name: 'Account & data' }).click();
    await expect(page).toHaveURL(ORIGIN + '/settings/account');
    await expect(page.getByText('Save to file', { exact: true })).toBeVisible();
    await page.goto('/');
    await move.getByRole('button', { name: 'Not now' }).click();
    await expect(move).toHaveCount(0);
    await expect(page.locator('article.card').first()).toBeVisible();
    // Keep the local page fixture reachable but give the installed app the offline launch signal.
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
    await page.reload();
    await expect(page.locator('article.card').first()).toBeVisible();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(move).toHaveCount(0);
  });
});
