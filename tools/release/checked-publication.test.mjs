/** The public version checked must match the version about to receive a pass. */
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { readPublication, requirePublication } from './checked-publication.mjs';

const releaseId = 'f'.repeat(16);
const manifest = JSON.stringify({ releaseId });
const manifestSha = createHash('sha256').update(manifest).digest('hex');
const manifestKey = 'releases/manifest.' + manifestSha.slice(0, 32) + '.json';
const html =
  '<meta name="fluent-release-manifest" content="/' +
  manifestKey +
  '"><meta name="fluent-release-manifest-sha256" content="' +
  manifestSha +
  '">';
const base = 'https://fixture.invalid';
const release = { generation: 7, releaseId, manifestKey, manifestSha };

it('accepts one public release only, without following a redirect or sending a cookie', async () => {
  const get = vi.fn(async (url) =>
    url === base + '/' ? new Response(html, { headers: { 'X-Fluent-Publication': '7' } }) : new Response(manifest)
  );
  const live = await readPublication(base, get);
  expect(live).toEqual(release);
  expect(get.mock.calls.map(([url]) => url)).toEqual([base + '/', base + '/' + manifestKey]);
  for (const [, init] of get.mock.calls) {
    expect(init.redirect).toBe('error');
    expect(init.headers).toBeUndefined();
  }
  expect(() => requirePublication(release, live)).not.toThrow();
  for (const key of Object.keys(live)) {
    expect(() => requirePublication(release, { ...live, [key]: 'other' })).toThrow();
    expect(() => requirePublication({ ...release, [key]: undefined }, live)).toThrow();
  }
});

it('rejects missing generation, a different manifest, malformed metadata or changed bytes', async () => {
  for (const [body, generation, bytes] of [
    [html, '0', manifest],
    [html.replace(manifestKey, '//other.invalid/file'), '7', manifest],
    [html.replace(manifestSha, 'a'.repeat(64)), '7', manifest],
    [html, '7', manifest + ' ']
  ]) {
    const get = vi.fn(async (url) =>
      url === base + '/' ? new Response(body, { headers: { 'X-Fluent-Publication': generation } }) : new Response(bytes)
    );
    await expect(readPublication(base, get)).rejects.toThrow();
    expect(get.mock.calls.every(([url]) => url.startsWith(base + '/'))).toBe(true);
  }
});
