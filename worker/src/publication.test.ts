// Link previews need absolute addresses (decision 0047). The release does not know where it is served, so its tags
// carry __FLUENT_ORIGIN__ (tools/release/link-preview.mjs) and the learner page fills in the address it was asked on.
// tests/browser/link-preview.spec.ts checks the same against a real release.
import { describe, expect, it } from 'vitest';
import type { Env } from './env.ts';
import { serveLearnerHtml } from './publication.ts';

const TEMPLATE = [
  '<html><head><meta name="fluent-publication" content="__FLUENT_PUBLICATION__">',
  '<meta property="og:url" content="__FLUENT_ORIGIN__/" />',
  '<meta property="og:image" content="__FLUENT_ORIGIN__/assets/link-preview.0123456789abcdef.png" />',
  '</head></html>'
].join('\n');

const env = {
  DB: {
    prepare: () => ({
      first: async () => ({ generation: 7, html_key: 'html/learner.a.html', html_sha256: 'f'.repeat(64) })
    })
  },
  OBJECTS: { get: async () => ({ text: async () => TEMPLATE }) }
} as unknown as Env;

const served = async (url: string) => (await serveLearnerHtml(new Request(url), env)).text();

describe('the learner page for link previews', () => {
  it('names the page and its preview image on the origin it was asked on', async () => {
    const html = await served('https://fluent.example/library');
    expect(html).toContain('<meta property="og:url" content="https://fluent.example/" />');
    expect(html).toContain(
      '<meta property="og:image" content="https://fluent.example/assets/link-preview.0123456789abcdef.png" />'
    );
    expect(html).not.toContain('__FLUENT_ORIGIN__');
  });

  it('cannot be made to break out of an attribute by the host it was asked on', async () => {
    const html = await served('https://a"b.example/');
    expect(html).toContain('content="https://a&#34;b.example/"');
  });
});
