import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { INTERFACE_LANGUAGES } from '@fluent/shared/api';
import { componentScope } from '../../tools/release/component-scope.ts';
import { readTokens } from './read-tokens.ts';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Admin has one document language. Select its labels at build time (0229).
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const language = html.match(/<html\s+lang="([^"]+)"/)?.[1];
if (!INTERFACE_LANGUAGES.some((tag) => tag === language)) throw new Error('Check the language of Admin in index.html.');

export default defineConfig({
  define: { 'import.meta.env.ADMIN_LANGUAGE': JSON.stringify(language) },
  plugins: [svelte({ compilerOptions: { discloseVersion: false, cssHash: componentScope() } })],
  css: {
    postcss: {
      plugins: [readTokens(['./src/', '../../packages/shared/src/'].map((folder) => new URL(folder, import.meta.url)))]
    }
  },
  base: '/admin/',
  build: {
    outDir: '../../build/admin',
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rollupOptions: { optimization: { inlineConst: true } },
    target: 'es2022',
    assetsInlineLimit: 0
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/content': 'http://127.0.0.1:8787',
      '/releases': 'http://127.0.0.1:8787'
    }
  }
});
