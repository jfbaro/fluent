import { expect, it } from 'vitest';
import { parseSync } from 'vite';
import { compactCalls, translationValues } from '../../apps/learner/compact-translations.ts';
import { en, readDictionary, stringKey } from '../../apps/learner/src/lib/i18n/strings.ts';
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

it('positions resolve every static label and leave dynamic keys and other calls alone', () => {
  const calls = Object.keys(en)
    .map((key) => `t('${key}', {n: 4})`)
    .join(';');
  const code = `import { t } from './i18n.svelte.ts'; const text = "Não 👋 t('close')"; t(key); menu.t("close"); ${calls}`;
  const keys = [];
  compactCalls(parseSync('labels.js', code).program, (start, end, value) => {
    const key = stringKey(Number(value));
    expect(code.slice(start, end)).toBe(`'${key}'`);
    expect(stringKey(key)).toBe(key);
    keys.push(key);
  });
  expect(keys).toEqual(Object.keys(en));
  compactCalls(parseSync('other.js', "import { t } from './other.ts'; t('close')").program, () => {
    throw new Error('Unrelated import changed');
  });
  const shadow = "import { t } from './i18n.svelte.ts'; t('close'); function fn(t) { t('close') }";
  compactCalls(parseSync('shadow.js', shadow).program, () => {
    throw new Error('Ambiguous binding changed');
  });
});

it('two components cannot silently share a style scope', () => {
  const scope = componentScope();
  const component = { name: 'Card', filename: 'Card.svelte', hash: () => '12345' };
  expect(scope(component)).toBe(scope(component));
  expect(() => scope({ ...component, filename: 'other/Card.svelte' })).toThrow(/CSS scope/);
});
