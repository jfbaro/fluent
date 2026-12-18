// What a shared link shows (decision 0047): every tag a preview service reads, plain copy, an image of the size the
// tags declare, and a robots.txt that lets any service read the page and the image but nothing else.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INTERFACE_LANGUAGES } from '../../packages/shared/src/api.ts';
import { previewBlock, selectPreview } from '../../packages/shared/src/link-preview.ts';
import { releaseObjects } from './copy-release.mjs';
import { LINK_PREVIEWS, ORIGIN_PLACEHOLDER, ROBOTS_TXT, linkPreviewTags } from './link-preview.mjs';

const ROOT = new URL('../..', import.meta.url).pathname;
const IMAGE = '/assets/link-preview.0123456789abcdef.png';

/** The tags as key -> content, the way a preview service reads them */
function readTags(tags) {
  const out = {};
  for (const tag of tags) {
    const m = /^<meta (?:name|property)="([^"]+)" content="([^"]*)" \/>$/.exec(tag);
    expect(m, tag).not.toBeNull();
    out[m[1]] = m[2];
  }
  return out;
}

/** RFC 9309: the longest matching rule wins, and Allow wins a tie */
function robotsAllows(path) {
  const rules = ROBOTS_TXT.split('\n')
    .map((line) => /^(Allow|Disallow):\s*(\S+)/.exec(line))
    .filter(Boolean)
    .map(([, kind, prefix]) => ({ allow: kind === 'Allow', prefix }))
    .filter((r) => path.startsWith(r.prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length || Number(b.allow) - Number(a.allow));
  return rules[0]?.allow ?? true;
}

describe.each(INTERFACE_LANGUAGES)('link preview tags in %s', (language) => {
  const preview = LINK_PREVIEWS[language];
  const tags = readTags(linkPreviewTags(language, IMAGE));

  it('carry everything WhatsApp, LinkedIn, Facebook, iMessage, Telegram, Slack, Discord and X read', () => {
    expect(Object.keys(tags).sort()).toEqual(
      [
        'description',
        'og:type',
        'og:site_name',
        'og:locale',
        'og:url',
        'og:title',
        'og:description',
        'og:image',
        'og:image:type',
        'og:image:width',
        'og:image:height',
        'og:image:alt',
        'twitter:card',
        'twitter:image:alt'
      ].sort()
    );
    expect(tags['twitter:card']).toBe('summary_large_image');
    expect(tags['og:description']).toBe(tags.description);
  });

  it('name the page and the image by absolute address, filled in by the Worker', () => {
    expect(tags['og:url']).toBe(`${ORIGIN_PLACEHOLDER}/?lang=${language}`);
    expect(tags['og:image']).toBe(`${ORIGIN_PLACEHOLDER}${IMAGE}`);
  });

  it('keep the copy short and plain', () => {
    const { title, description, image } = preview;
    // Longer titles and descriptions are cut off in a chat bubble or a feed.
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeLessThanOrEqual(120);
    // A chat may omit the image. The remaining text still needs to identify the language being learned.
    expect(description).toMatch(/English|inglês|inglés|anglais/);
    expect(image.alt).toContain(preview.headline);
    expect(image.alt).toContain(preview.audience);
    for (const text of [title, description, image.alt]) expect(text).not.toMatch(/[—–]/);
  });

  it('point at an image of the size and type they declare', () => {
    const { source, width, height, type } = preview.image;
    const png = readFileSync(join(ROOT, source));
    expect(type).toBe('image/png');
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
  });
});

describe('robots.txt', () => {
  it('lets any service read the learner page and the preview image', () => {
    for (const path of ['/', '/library', IMAGE]) expect(robotsAllows(path), path).toBe(true);
  });

  it('keeps crawlers out of the API, the admin and the objects that cost R2 reads', () => {
    const closed = [
      '/api/v1/me',
      '/admin/',
      '/assets/index-abc123.js',
      '/audio/clip.mp3',
      '/content/catalog.json',
      '/releases/manifest.json',
      '/privacy',
      '/sw.js'
    ];
    for (const path of closed) expect(robotsAllows(path), path).toBe(false);
  });
});

it('release copying sees every language but the visitor gets one set of tags', () => {
  const images = INTERFACE_LANGUAGES.map(
    (language) => `/assets/link-preview.${LINK_PREVIEWS[language].locale}.0123456789abcdef.png`
  );
  const blocks = INTERFACE_LANGUAGES.map((language, i) => previewBlock(language, linkPreviewTags(language, images[i])));
  const html = blocks.join('');
  const keys = releaseObjects({
    html,
    htmlKey: 'html/page.html',
    manifestKey: 'releases/test.json',
    manifestSha256: '',
    manifest: { assets: [] }
  }).map((o) => o.key);
  for (const [i, language] of INTERFACE_LANGUAGES.entries()) {
    expect(keys).toContain(images[i].slice(1));
    expect(robotsAllows(images[i])).toBe(true);
    expect(selectPreview(html, language)).toBe(linkPreviewTags(language, images[i]).join('\n'));
  }
});
