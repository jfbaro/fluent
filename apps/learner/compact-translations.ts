import type { Plugin } from 'vite';
import { en, type Dictionary, type StringKey } from './src/lib/strings.ts';
import es from './src/lib/strings-es.ts';
import pt from './src/lib/strings-pt-br.ts';
import fr from './src/lib/strings-fr.ts';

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
      if (id.endsWith(`/lib/strings-${language}.ts`))
        return `export default ${JSON.stringify(translationValues(dictionary))};`;
    }
  }
};
