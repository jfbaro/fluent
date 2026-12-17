import { defineConfig } from 'vite';
import { componentScope } from '../../tools/release/component-scope.ts';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte({ compilerOptions: { discloseVersion: false, cssHash: componentScope() } })],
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
