import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { build, parseSync, preprocessCSS, resolveConfig } from 'vite';
import { namedIn } from '../../apps/admin/read-tokens.ts';
import { languages, messages } from '../../apps/admin/src/lib/invitation-copy.ts';
import { compactCalls, translationValues } from '../../apps/learner/compact-translations.ts';
import { en, readDictionary, stringKey } from '../../apps/learner/src/lib/i18n/strings.ts';
import es from '../../apps/learner/src/lib/i18n/strings-es.ts';
import pt from '../../apps/learner/src/lib/i18n/strings-pt-br.ts';
import fr from '../../apps/learner/src/lib/i18n/strings-fr.ts';
import { ROOT } from '../local-files.mjs';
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

const ADMIN = join(ROOT, 'apps/admin');

it('a token counts as read when styles, markup or code name it, not when they only set it', () => {
  const read = namedIn([
    '.a { color: var(--ink); --unread: 1px; --also-unread : 2px }',
    '<i style:width="calc(var(--pad) * 2)"></i>',
    "el.style.getPropertyValue('--fit')"
  ]);
  expect([...read].sort()).toEqual(['--fit', '--ink', '--pad']);
});

it('Admin’s styles leave out the learner’s tokens and keep every token they read (0587)', async () => {
  const file = join(ADMIN, 'src/styles/admin.css');
  const config = await resolveConfig({ root: ADMIN, configFile: join(ADMIN, 'vite.config.ts') }, 'build');
  const { code } = await preprocessCSS(readFileSync(file, 'utf8'), file, config);
  const set = new Set([...code.matchAll(/(?<![\w-])(--[a-z][\w-]*)\s*:/g)].map(([, name]) => name));
  expect(set).toContain('--ink');
  for (const learners of ['--card-perspective', '--act-knew', '--google-fill', '--fs-display'])
    expect(set).not.toContain(learners);
  // The text fitter sets this one from code
  const read = [...code.matchAll(/var\((--[a-z][\w-]*)\)/g)].map(([, name]) => name);
  expect(read.filter((name) => !set.has(name))).toEqual(['--word-size']);
});

it('Admin ships its own words in one language, and only the invitations it sends in four (0587)', async () => {
  const { output } = await build({ root: ADMIN, logLevel: 'error', build: { write: false } });
  let code = output.map((file) => file.code ?? '').join('\n');
  expect(code).toContain('Owner alerts');
  for (const text of [languages, ...Object.values(messages)].flatMap((words) => Object.values(words)))
    code = code.replaceAll(text, '');
  expect(code.match(/[^`"']*[áàâãçéêíñóôõú][^`"']*/gi) ?? []).toEqual([]);
});
