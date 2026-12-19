/** Shared link previews (0047, 0211). The Worker supplies the public origin and selects one language. */
import { sharePath } from '../../packages/shared/src/link-preview.ts';
import { preview as en } from '../../apps/learner/src/lib/i18n/strings.ts';
import { preview as pt } from '../../apps/learner/src/lib/i18n/strings-pt-br.ts';
import { preview as es } from '../../apps/learner/src/lib/i18n/strings-es.ts';
import { preview as fr } from '../../apps/learner/src/lib/i18n/strings-fr.ts';

export const ORIGIN_PLACEHOLDER = '__FLUENT_ORIGIN__';

function preview(copy, locale) {
  return {
    ...copy,
    locale,
    image: {
      source: `apps/learner/src/assets/link-preview.${locale}.png`,
      width: 1200,
      height: 630,
      type: 'image/png',
      alt: `Fluent. ${copy.headline} ${copy.audience}`
    }
  };
}

export const LINK_PREVIEWS = {
  en: preview(en, 'en_US'),
  'pt-BR': preview(pt, 'pt_BR'),
  es: preview(es, 'es_ES'),
  fr: preview(fr, 'fr_FR')
};

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The head tags of the learner page; imagePath is the image's content-addressed path, such as /assets/x.png */
export function linkPreviewTags(language, imagePath) {
  const { title, description, locale, image } = LINK_PREVIEWS[language];
  const tags = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'Fluent'],
    ['property', 'og:locale', locale],
    ['property', 'og:url', `${ORIGIN_PLACEHOLDER}${sharePath(language)}`],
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
