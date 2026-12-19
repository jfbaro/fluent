#!/usr/bin/env node
/** Bundles the learner service worker to the stable URL /sw.js (Worker static assets). */
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../local-files.mjs';

const outDir = join(ROOT, 'build/worker-assets');
mkdirSync(outDir, { recursive: true });
await build({
  entryPoints: [join(ROOT, 'apps/learner/src/sw/service-worker.ts')],
  outfile: join(outDir, 'sw.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning'
});
console.log('service worker: build/worker-assets/sw.js');
