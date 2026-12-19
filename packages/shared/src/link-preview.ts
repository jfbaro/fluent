/**
 * Link previews (decisions 0047 and 0211): the shared path, and the preview tags of one language in the page.
 */
import type { InterfaceLanguage } from './api.ts';

/** Only the preview language travels with the link. It never changes the reader's settings. */
export function sharePath(language: InterfaceLanguage): string {
  return `/?lang=${language}`;
}

/** Keep every image visible to release copying, then send only the selected tags to a visitor (0211). */
export function previewBlock(language: InterfaceLanguage, tags: string[]): string {
  return `<!--preview:${language}-->${tags.join('\n')}<!--/preview-->`;
}

export function selectPreview(html: string, language: InterfaceLanguage): string {
  return html.replace(/<!--preview:([\w-]+)-->([\s\S]*?)<!--\/preview-->/g, (_, code, tags) =>
    code === language ? tags : ''
  );
}
