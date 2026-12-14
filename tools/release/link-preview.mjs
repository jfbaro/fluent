/**
 * What a shared link to Fluent shows (decision 0047): the title, description and image that WhatsApp, LinkedIn,
 * Facebook, iMessage, Telegram, Slack, Discord, X and the rest read from the learner page, and the robots.txt that
 * lets every one of them read it. In English only: link previews read it, the app never shows it.
 *
 * Addresses in a preview must be absolute, and the release does not know where it will be served, so the tags carry
 * ORIGIN_PLACEHOLDER and the Worker writes the request's origin in its place (worker/src/publication.ts).
 */

export const ORIGIN_PLACEHOLDER = '__FLUENT_ORIGIN__';

export const LINK_PREVIEW = {
  title: 'Fluent: for English that’s already good',
  description:
    '2,700 idioms and expressions that native speakers use without thinking, each with its meaning, a real ' +
    'example and audio. Spaced repetition brings them back just before you forget.',
  image: {
    /** Rendered from the real study card by npm run render:link-preview */
    source: 'apps/learner/src/assets/link-preview.png',
    width: 1200,
    height: 630,
    type: 'image/png',
    alt: 'A Fluent study card for “in the same breath”, with its pronunciation and the Missed it and Knew it buttons.'
  }
};

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The head tags of the learner page; imagePath is the image's content-addressed path, such as /assets/x.png */
export function linkPreviewTags(imagePath) {
  const { title, description, image } = LINK_PREVIEW;
  const tags = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'Fluent'],
    ['property', 'og:locale', 'en_US'],
    ['property', 'og:url', `${ORIGIN_PLACEHOLDER}/`],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:image', `${ORIGIN_PLACEHOLDER}${imagePath}`],
    ['property', 'og:image:type', image.type],
    ['property', 'og:image:width', String(image.width)],
    ['property', 'og:image:height', String(image.height)],
    ['property', 'og:image:alt', image.alt],
    // X reads its own card type and falls back to the og: tags for the rest, except the image's description.
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:image:alt', image.alt]
  ];
  // nosemgrep: javascript.lang.security.html-in-template-string -- names are the constants above; content is escaped
  return tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escape(value)}" />`);
}

/**
 * Every service may read the learner page and its preview image, so a link shows its preview wherever it is shared,
 * including services this file never names. Search engines read the page too, but its robots tag says noindex, so
 * they do not list it. The rest stays closed: the API, the admin, and the R2 objects a crawler would cost reads on.
 */
export const ROBOTS_TXT = `# Fluent: link previews may read the learner page and its preview image (decision 0047).
User-agent: *
Allow: /assets/link-preview.
Disallow: /admin
Disallow: /api/
Disallow: /assets/
Disallow: /audio/
Disallow: /content/
Disallow: /privacy
Disallow: /releases/
Disallow: /sw.js
`;
