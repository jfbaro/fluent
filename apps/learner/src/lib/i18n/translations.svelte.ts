/** Reactive access to translation shards, loaded on demand and cached for the page lifetime. */
import type { LocaleCode } from '@fluent/shared/release';
import { locale, type Card } from '../study/content.ts';
import type { ContentLanguage } from '../settings.svelte.ts';

class Translations {
  loaded = $state<Partial<Record<LocaleCode, Record<string, [string, string]>>>>({});
  private pending = new Set<LocaleCode>();

  ensure(code: LocaleCode): void {
    if (this.loaded[code] || this.pending.has(code)) return;
    this.pending.add(code);
    locale(code)
      .then((shard) => (this.loaded = { ...this.loaded, [code]: shard.entries }))
      .catch(() => undefined)
      .finally(() => this.pending.delete(code));
  }

  get(code: LocaleCode, id: string): [string, string] | null {
    this.ensure(code);
    return this.loaded[code]?.[id] ?? null;
  }
}

export const translations = new Translations();

/**
 * A card's meaning in the learner's Meaning language, with the language it is really in: English for personal
 * expressions and until the translation has loaded.
 */
export function meaningOf(c: Card, lang: ContentLanguage): { text: string; lang: ContentLanguage } {
  const translated = lang === 'en' || c.personal ? null : translations.get(lang, c.i);
  return translated && lang !== 'en' ? { text: translated[0], lang } : { text: c.m, lang: 'en' };
}

type Highlight = typeof import('../study/highlight.ts').highlight;
/**
 * The emphasis of the expression in its example (highlight.ts) is a script of its own, out of the launch scripts:
 * only the back of a card shows it. It loads in the background after the first card (preloadHighlight), and a face
 * read before that shows the example plain for a moment.
 */
let emphasize = $state.raw<Highlight | null>(null);
let loading: Promise<void> | null = null;

export function preloadHighlight(): Promise<void> {
  loading ??= import('../study/highlight.ts').then(
    (module) => void (emphasize = module.highlight),
    () => void (loading = null)
  );
  return loading;
}

export function highlight(...args: Parameters<Highlight>): ReturnType<Highlight> {
  if (!emphasize) void preloadHighlight();
  return emphasize ? emphasize(...args) : null;
}
