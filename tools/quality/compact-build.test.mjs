import { expect, it } from 'vitest';
import { translationValues } from '../../apps/learner/compact-translations.ts';
import { en, readDictionary } from '../../apps/learner/src/lib/i18n/strings.ts';
import es from '../../apps/learner/src/lib/i18n/strings-es.ts';
import pt from '../../apps/learner/src/lib/i18n/strings-pt-br.ts';
import fr from '../../apps/learner/src/lib/i18n/strings-fr.ts';
import { componentScope } from '../release/component-scope.ts';

it('the compact files restore every label and English fallback regardless of source key order', () => {
  for (const dictionary of [pt, es, fr]) {
    const reversed = Object.fromEntries(Object.entries(dictionary).reverse());
    const values = translationValues(reversed);
    expect(readDictionary(JSON.parse(JSON.stringify(values)))).toEqual({ ...en, ...dictionary });
    expect(readDictionary(dictionary)).toBe(dictionary);
  }
});

it('two components cannot silently share a style scope', () => {
  const scope = componentScope();
  const component = { name: 'Card', filename: 'Card.svelte', hash: () => '12345' };
  expect(scope(component)).toBe(scope(component));
  expect(() => scope({ ...component, filename: 'other/Card.svelte' })).toThrow(/CSS scope/);
});
