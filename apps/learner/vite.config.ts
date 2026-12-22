import { defineConfig } from 'vite';
import { componentScope } from '../../tools/release/component-scope.ts';
import { compactLabels, compactTranslations } from './compact-translations.ts';
import { svelte } from '@sveltejs/vite-plugin-svelte';

/**
 * The launch script must have no importers. A screen importing it would change its own
 * URL whenever another screen changes. Keep their common dependencies here (0455).
 */
const SHARED = [
  /\/lib\/(app|reminders|audio|i18n\/translations|progress\/sync-status|platform\/home-screen)\.svelte\.ts$/,
  /\/lib\/study\/(study|gesture-demo-replay)\.svelte\.ts$/,
  /\/lib\/study\/(gesture-demo|tap-lock)\.ts$/,
  /\/lib\/(usage\/frames|address|share|share-invitation|overflow|load-once)\.ts$/,
  /\/lib\/progress\/(backup|backup-offer|profile)\.ts$/,
  /\/lib\/listen\/(listen-entry|listen-choices)\.ts$/,
  /\/components\/(ToggleRow|MiniPlay|Toggle|DontAskAgain|Offer|Toast|Sheet|ConfirmSheet)\.svelte$/,
  /\/components\/(Brand|ButtonLabel|AudioRow|ExpressionTitle|TopBar|ProgressBar|ProgressRing)\.svelte$/,
  /\/packages\/shared\/src\/(clipboard\.ts|invitations\.ts|components\/(EmailAddress|Segmented)\.svelte)$/
];

/** Svelte, the scheduler and the bytes helpers stay the same across app edits: what imports only them keeps its URL */
const VENDOR = [/\/node_modules\/(ts-fsrs|@open-spaced-repetition|svelte)/, /\/packages\/shared\/src\/bytes\.ts$/];

/** Whether a module's path is one of these */
const among = (paths: RegExp[]) => (id: string) => paths.some((path) => path.test(id));

// Content-addressed output: every emitted file name carries a hash of its bytes, so unchanged code keeps
// its URL across releases (docs/architecture/cache-offline-release-spec.md, section 3.2).
export default defineConfig({
  plugins: [
    compactTranslations,
    svelte({ compilerOptions: { discloseVersion: false, cssHash: componentScope() } }),
    compactLabels
  ],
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
    // Private maps for Health's stacks (decision 0484): no comment in the scripts points to them, and the release
    // publishes them under maps/, which the Worker never serves to phones
    sourcemap: 'hidden',
    rollupOptions: {
      optimization: { inlineConst: true },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        sourcemapExcludeSources: true,
        // Sync and merging load together after Study.
        codeSplitting: {
          groups: [
            { name: 'vendor', test: among(VENDOR), priority: 2 },
            { name: 'shared', test: among(SHARED), priority: 1 }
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
