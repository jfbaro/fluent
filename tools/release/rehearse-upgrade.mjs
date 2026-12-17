#!/usr/bin/env node
/**
 * The update rehearsal (decision 0108): a phone on a release that phones still run takes this commit's release.
 *
 *   node tools/release/rehearse-upgrade.mjs --from <commit> --project chrome|safari
 *
 * 1. Checks out <commit> beside this one (in REHEARSAL_DIR, by default fluent-rehearsal in the system's temporary
 *    folder), installs its packages and runs tests/upgrade/install-base.spec.ts there with that commit's own Worker
 *    and helpers: a learner installs the app in a browser profile that is kept (phone/), studies and goes offline
 *    ready.
 * 2. Starts this commit's Worker on the same database, objects and secrets, as a production deploy does (new
 *    migrations, new /sw.js, a new release as the next generation), and runs tests/upgrade/rehearsal.spec.ts with
 *    the same profile. From the newest base, the one production serves, it also republishes that release and then
 *    this one, as the admin's Republish rolls production back and forth.
 *
 * It needs this checkout to have no Worker state of its own (worker/.wrangler, worker/.dev.vars): CI starts fresh.
 * On a computer, run it in a fresh clone or worktree. CI runs it for every base in upgrade-bases.json
 * (.github/workflows/rehearsal.yml), and `npm run deploy` refuses production without it (release-gate.mjs).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({
  options: { from: { type: 'string' }, project: { type: 'string' } }
});
if (!values.from || !['chrome', 'safari'].includes(values.project ?? ''))
  throw new Error('usage: rehearse-upgrade.mjs --from <commit> --project chrome|safari');

/** Outside this checkout, so that its own tools never read the base's files */
const work = process.env.REHEARSAL_DIR ?? join(tmpdir(), 'fluent-rehearsal');
const base = join(work, 'base');
const commitOf = (ref) => execFileSync('git', ['rev-parse', `${ref}^{commit}`], { cwd: root, encoding: 'utf8' }).trim();
// A Worker rollback only from the release production serves now: that is the Worker a rollback goes back to
const bases = JSON.parse(readFileSync(join(root, 'tools/release/upgrade-bases.json'), 'utf8')).production;
const rollback = bases.at(-1)?.commit === commitOf(values.from);
const env = {
  ...process.env,
  REHEARSAL_PROFILE: join(work, 'phone'),
  REHEARSAL_RESULT: join(work, 'base-result.json'),
  REHEARSAL_BASE: base,
  REHEARSAL_ROLLBACK: rollback ? '1' : ''
};
const run = (cwd, cmd, args) => execFileSync(cmd, args, { cwd, env, stdio: 'inherit' });

const BASE = process.env.BASE ?? 'http://127.0.0.1:8787';
const answers = () =>
  fetch(`${BASE}/`).then(
    () => true,
    () => false
  );
if (await answers())
  throw new Error(`something already answers on ${BASE}: stop it first, the rehearsal starts its own Workers`);
for (const own of ['worker/.wrangler', 'worker/.dev.vars'])
  if (existsSync(join(root, own)) && !lstatSync(join(root, own)).isSymbolicLink())
    throw new Error(`${own} exists here: run the rehearsal in a fresh clone or worktree, as CI does`);

// 1. The base release, with its own code, helpers and Worker
if (existsSync(base)) run(root, 'git', ['worktree', 'remove', '--force', base]);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
run(root, 'git', ['worktree', 'add', '--detach', base, values.from]);
run(base, 'npm', ['ci', '--no-audit', '--no-fund']);
copyFileSync(join(root, 'tests/upgrade/install-base.spec.ts'), join(base, 'tests/browser/upgrade-base.spec.ts'));
copyFileSync(join(root, 'tests/upgrade/phone.ts'), join(base, 'tests/browser/phone.ts'));
// This half only sets the phone up, with the old release's own bugs: generation 4's first setup can stall (R54, fixed
// in generation 5). Keep the failure on that phone (0199), even if the old config enables retries on CI.
run(base, 'npx', [
  'playwright',
  'test',
  '-c',
  'tests/browser/playwright.config.ts',
  'upgrade-base.spec.ts',
  `--project=${values.project}`,
  '--retries=0',
  '--reporter=list'
]);

// 2. This commit over the same database, objects and secrets, as a deploy over production. The base's Worker must
// have let go of the address first.
for (let i = 0; i < 30 && (await answers()); i++) await new Promise((r) => setTimeout(r, 1000));
for (const shared of ['worker/.wrangler', 'worker/.dev.vars']) {
  rmSync(join(root, shared), { force: true });
  symlinkSync(join(base, shared), join(root, shared));
}
run(root, 'npx', ['playwright', 'test', '-c', 'tests/upgrade/playwright.config.ts', `--project=${values.project}`]);
