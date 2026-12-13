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

test('a shared link shows a title, a description and a close-up of a study card', async ({ request }) => {
  const res = await request.get('/', { headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(tag(html, 'og:title')).toMatch(/^Fluent: /);
  expect(tag(html, 'og:description')).toBeTruthy();
  expect(tag(html, 'og:description')).toBe(tag(html, 'description'));
  expect(tag(html, 'og:url')).toBe(`${ORIGIN}/`);
  expect(tag(html, 'twitter:card')).toBe('summary_large_image');
  expect(tag(html, 'og:image:alt')).toContain('study card');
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
