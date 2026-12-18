import { expect, it } from 'vitest';
import { privacyPage } from './privacy.ts';

it('selects a fixed policy and keeps unrecognised language values out of the page', async () => {
  const url = new URL('https://fixture.invalid/privacy');
  url.searchParams.set('lang', '"><img src=x>');
  const page = privacyPage(new Request(url, { headers: { 'Accept-Language': 'fr-CA, en;q=0.5' } }));
  expect(page.headers.get('Content-Language')).toBe('fr');
  expect(page.headers.get('Vary')).toBe('Accept-Language');
  const html = await page.text();
  expect(html).toContain('trois mois');
  expect(html).not.toContain('<img');
  expect(await privacyPage(new Request('https://fixture.invalid/privacy')).text()).toContain('Account &amp; data');
});
