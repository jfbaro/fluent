#!/usr/bin/env node
/** Routine release: build, deploy the Worker (stable /sw.js and /admin), then publish the learner release. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const config = join(root, '.fluent/wrangler.production.jsonc');
if (!existsSync(config)) throw new Error('Run npm run setup:cloudflare first.');
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });
run('npm', ['run', 'build']);
run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--remote', '--config', config]);
run('npx', ['wrangler', 'deploy', '--config', config]);
run('node', ['tools/release/publish.mjs', ...process.argv.slice(2)]);
