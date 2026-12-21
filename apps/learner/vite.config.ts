import { defineConfig } from 'vite';
import { componentScope } from '../../tools/release/component-scope.ts';
import { compactTranslations } from './compact-translations.ts';
import { svelte } from '@sveltejs/vite-plugin-svelte';

/**
 * What the main script and the scripts loaded on demand (Listen, the signed-out screens) both use, in a script of its
 * own. On demand scripts then import from it, not from the main script, so a change to the main script changes only
 * the on-demand scripts that need it (updates.spec.ts counts what a new release downloads). Left to itself, the
 * bundler moves these between scripts whenever the imports change.
 */
const SHARED = [
  /\/lib\/(i18n\/strings|study\/gestures|listen\/listen-choices)\.ts$/,
  // The study card's motion, which the gesture demonstration loaded on demand shares with Study (decision 0290)
  /\/lib\/(study\/(card-turn|gesture-demo|swipe)|platform\/haptics|motion)\.ts$/,
  /\/lib\/(i18n\/i18n|settings|router)\.svelte\.ts$/,
  // The study state and what it reads at launch, which Listen and the screens loaded on demand also import
  /\/lib\/study\/study\.svelte\.ts$/,
  /\/lib\/(api|study\/level)\.ts$/,
  // Keep the ring in the existing shared download. Both Listen screens use it (0426).
  /\/components\/(Icon|TopBar|ProgressRing)\.svelte/,
  /\/packages\/shared\/src\/(fit-text|fsrs-settings|languages|typeset)\.ts$/,
  /\/packages\/shared\/src\/components\/Segmented\.svelte/
];

// Content-addressed output: every emitted file name carries a hash of its bytes, so unchanged code keeps
// its URL across releases (docs/architecture/cache-offline-release-spec.md, section 3.2).
export default defineConfig({
  plugins: [compactTranslations, svelte({ compilerOptions: { discloseVersion: false, cssHash: componentScope() } })],
  base: '/',
  build: {
    outDir: '../../build/learner',
    emptyOutDir: true,
    cssMinify: 'esbuild',
    target: 'es2022',
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    manifest: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      optimization: { inlineConst: true },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        // Third-party code lives in its own chunk so an app change does not cascade into the lazily
        // loaded scheduler models, which import shared helpers from it. Taken first, so `shared` never pulls it in.
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /node_modules\/(ts-fsrs|@open-spaced-repetition|svelte)/,
              priority: 2
            },
            { name: 'shared', test: (id: string) => SHARED.some((path) => path.test(id)), priority: 1 }
          ]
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
