/**
 * Vite plugin for the release build: each translation file ships only its values, in the order of the English keys
 * the shared script already carries (decisions 0192 and 0463).
 */
import { Visitor, type ESTree, type Plugin } from 'vite';
import { en, STRING_KEYS, type Dictionary } from './src/lib/i18n/strings.ts';
import es from './src/lib/i18n/strings-es.ts';
import pt from './src/lib/i18n/strings-pt-br.ts';
import fr from './src/lib/i18n/strings-fr.ts';

/** The English keys already travel in the shared script. Each language file needs only the values (0192). */
export function translationValues(dictionary: Dictionary): string[] {
  return STRING_KEYS.map((key) => dictionary[key] ?? en[key]);
}

const positions = new Map<string, number>(STRING_KEYS.map((key, index) => [key, index]));

/** Replace literal calls to the imported translator. Keep computed keys and unrelated strings intact. */
export function compactCalls(program: ESTree.Program, replace: (from: number, to: number, value: string) => void) {
  const translated = program.body.some(
    (node) =>
      node.type === 'ImportDeclaration' &&
      node.source.value.endsWith('/i18n.svelte.ts') &&
      node.specifiers.some(
        (s) =>
          s.type === 'ImportSpecifier' &&
          s.local.name === 't' &&
          s.imported.type === 'Identifier' &&
          s.imported.name === 't'
      )
  );
  if (!translated) return;
  // A local variable can have the same name. Skip the whole module unless every t is
  // an import, a direct call or a property like card.t.
  const known = new Set<number>();
  const calls: [number, number, string][] = [];
  let ambiguous = false;
  new Visitor({
    ImportSpecifier(node) {
      known.add(node.local.start);
      known.add(node.imported.start);
    },
    MemberExpression(node) {
      if (!node.computed) known.add(node.property.start);
    },
    Identifier(node) {
      if (node.name === 't' && !known.has(node.start)) ambiguous = true;
    },
    CallExpression(node) {
      if (node.callee.type !== 'Identifier' || node.callee.name !== 't') return;
      known.add(node.callee.start);
      const [key] = node.arguments;
      if (key?.type !== 'Literal' || typeof key.value !== 'string') return;
      const index = positions.get(key.value);
      if (index !== undefined) calls.push([key.start, key.end, String(index)]);
    }
  }).visit(program);
  if (!ambiguous) for (const call of calls) replace(...call);
}

export const compactLabels: Plugin = {
  name: 'compact-labels',
  apply: 'build',
  enforce: 'post',
  transform(code, id, options) {
    if (!id.includes('/learner/src/') || !code.includes('i18n.svelte.ts')) return;
    const source = options?.magicString;
    const program = options?.ast;
    if (!source || !program) return;
    compactCalls(program, (start, end, value) => source.overwrite(start, end, value));
    return { code: source };
  }
};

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
