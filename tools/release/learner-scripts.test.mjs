/** Catch indirect startup downloads and imports that invalidate unrelated files. */
import { expect, it } from 'vitest';
import { checkLaunch } from './learner-scripts.mjs';

it('keeps deferred screens off the launch path and independent of the launcher', () => {
  const graph = {
    'index.html': { isEntry: true, imports: ['common'], dynamicImports: ['settings'] },
    common: { name: 'shared', imports: ['svelte'] },
    svelte: { name: 'vendor' },
    settings: { name: 'settings-pages', imports: ['common'] }
  };
  expect(() => checkLaunch(graph)).not.toThrow();
  graph.common.imports.push('settings');
  expect(() => checkLaunch(graph)).toThrow(/at launch: settings/);
  graph.common.imports.pop();
  graph.settings.imports.push('index.html');
  expect(() => checkLaunch(graph)).toThrow(/imports the launcher/);
});
