#!/usr/bin/env node
/** Bundles the learner service worker to the stable URL /sw.js (Worker static assets). */
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = join(root, 'build/worker-assets');
mkdirSync(outDir, { recursive: true });
await build({
  entryPoints: [join(root, 'apps/learner/src/sw/service-worker.ts')],
  outfile: join(outDir, 'sw.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning'
});
console.log('service worker: build/worker-assets/sw.js');
