/** Reactive access to translation shards, loaded on demand and cached for the page lifetime. */
import type { LocaleCode } from '@fluent/shared/release';
import { locale } from './content.ts';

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

export { highlight } from './highlight.ts';
