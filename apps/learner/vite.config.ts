import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Content-addressed output: every emitted file name carries a hash of its bytes, so unchanged code keeps
// its URL across releases (docs/architecture/cache-offline-release-spec.md, section 3.2).
export default defineConfig({
  plugins: [svelte()],
  base: '/',
  build: {
    outDir: '../../build/learner',
    emptyOutDir: true,
    target: 'es2022',
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    manifest: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        // Third-party code lives in its own chunk so an app change does not cascade into the lazily
        // loaded scheduler models, which import shared helpers from it.
        manualChunks(id: string) {
          if (
            id.includes('node_modules/ts-fsrs') ||
            id.includes('node_modules/@open-spaced-repetition') ||
            id.includes('node_modules/svelte')
          )
            return 'vendor';
          return undefined;
        }
      }
    }
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/content': 'http://127.0.0.1:8787',
      '/releases': 'http://127.0.0.1:8787',
      '/audio': 'http://127.0.0.1:8787'
    }
  }
});
