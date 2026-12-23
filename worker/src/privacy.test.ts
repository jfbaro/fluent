import { expect, it } from 'vitest';
import { INTERFACE_LANGUAGES } from '@fluent/shared/api';
import { privacyHtml } from './privacy-policy.ts';
import { privacyPage } from './privacy.ts';

/** The files the build writes, as Static Assets serves them */
const files = new Map(INTERFACE_LANGUAGES.map((language) => [`/privacy/${language}`, privacyHtml(language)]));
const ASSETS = {
  fetch: async (input: RequestInfo | URL) => {
    const html = files.get(new URL((input as Request).url).pathname);
    return new Response(html ?? null, { status: html ? 200 : 404 });
  }
} as Fetcher;

it('selects a fixed policy and keeps unrecognised language values out of the page', async () => {
  const url = new URL('https://fixture.invalid/privacy');
  url.searchParams.set('lang', '"><img src=x>');
  const page = await privacyPage(new Request(url, { headers: { 'Accept-Language': 'fr-CA, en;q=0.5' } }), { ASSETS });
  expect(page.headers.get('Content-Language')).toBe('fr');
  expect(page.headers.get('Vary')).toBe('Accept-Language');
  const html = await page.text();
  expect(html).toContain('trois mois');
  expect(html).not.toContain('<img');
  const plain = await privacyPage(new Request('https://fixture.invalid/privacy'), { ASSETS });
  expect(await plain.text()).toContain('Account &amp; data');
});

it('has the five sections in every language', () => {
  for (const [path, html] of files) {
    expect(html.match(/<html lang="([^"]+)">/)?.[1]).toBe(path.split('/')[2]);
    expect(html.match(/<h2>/g)).toHaveLength(5);
  }
});
