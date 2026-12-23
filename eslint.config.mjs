/**
 * The one question the type check does not ask (0582): is every promise waited for? A forgotten one fails in silence,
 * and in a test it makes the result depend on luck. Style is Prettier's and unused code is knip's, so nothing else is
 * asked here. A promise left to run on its own says so with `void`.
 */
import * as svelteParser from 'svelte-eslint-parser';
import { parser, plugin } from 'typescript-eslint';

const rules = {
  'promises/no-floating-promises': 'error',
  // An `if` on a promise is always true. A handler that returns one is fine: the first rule reads what it does.
  'promises/no-misused-promises': ['error', { checksVoidReturn: false }]
};

/** The files one tsconfig describes, read with its types: a component by its script and every handler in its markup */
const typed = (project, ...files) => {
  const types = { project, tsconfigRootDir: import.meta.dirname, extraFileExtensions: ['.svelte'] };
  const shared = { plugins: { promises: plugin }, rules };
  return [
    {
      ...shared,
      files: files.map((path) => `${path}/**/*.{ts,mjs}`),
      languageOptions: { parser, parserOptions: types }
    },
    {
      ...shared,
      files: files.map((path) => `${path}/**/*.svelte`),
      languageOptions: { parser: svelteParser, parserOptions: { ...types, parser } }
    }
  ];
};

export default [
  { ignores: ['**/build/**', 'TRASH/**', '**/*.d.ts', '*.mjs', 'apps/*/*.ts', 'apps/*/*.mjs'] },
  ...typed('packages/shared/tsconfig.json', 'packages/shared/src'),
  ...typed('apps/learner/tsconfig.json', 'apps/learner/src'),
  ...typed('apps/learner/tsconfig.sw.json', 'apps/learner/src/sw'),
  ...typed('apps/admin/tsconfig.json', 'apps/admin/src'),
  ...typed('worker/tsconfig.json', 'worker/src'),
  ...typed('tests/tsconfig.json', 'tests/browser', 'tests/support', 'tests/upgrade'),
  ...typed(['tests/properties/tsconfig.json', 'tests/properties/tsconfig.worker.json'], 'tests/properties'),
  ...typed('tools/tsconfig.json', 'tools', 'tests/perf')
];
