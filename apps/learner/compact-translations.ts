/**
 * Vite plugin for the release build: each translation file ships only its values, in the order of the English keys
 * the shared script already carries (decision 0192).
 */
import type { Plugin } from 'vite';
import { en, type Dictionary, type StringKey } from './src/lib/i18n/strings.ts';
import es from './src/lib/i18n/strings-es.ts';
import pt from './src/lib/i18n/strings-pt-br.ts';
import fr from './src/lib/i18n/strings-fr.ts';

/** The English keys already travel in the shared script. Each language file needs only the values (0192). */
export function translationValues(dictionary: Dictionary): string[] {
  return (Object.keys(en) as StringKey[]).map((key) => dictionary[key] ?? en[key]);
}

export const compactTranslations: Plugin = {
  name: 'compact-translations',
  apply: 'build',
  enforce: 'pre',
  load(id) {
    for (const [language, dictionary] of Object.entries({ 'pt-br': pt, es, fr })) {
      if (id.endsWith(`/lib/i18n/strings-${language}.ts`))
        return `export default ${JSON.stringify(translationValues(dictionary))};`;
    }
  }
};
