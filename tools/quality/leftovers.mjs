/**
 * What changes leave behind and no build notices (0516). Each search returns plain lines: a place, and why it is there.
 * They are leads for a person to judge, not failures: consolidate.mjs prints them, and docs/done.md says who decides.
 * What a machine can decide alone is a test in this folder instead, and fails the pull request.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { COUNTER_NOTES } from '../../packages/shared/src/usage-notes.ts';
import { ROOT } from '../local-files.mjs';
import { linkProblems } from './contract.mjs';
import { browserSkips } from './skipped-tests.mjs';

const DAY_MS = 86_400_000;
/** A skip is worth checking again after this long: browsers change */
const SKIP_DAYS = 90;
/** A decision nobody took back up after this long is built, or dropped */
const PROPOSED_DAYS = 14;
const TEXT = /\.(ts|mjs|js|svelte|css|html|md|json|jsonc|yml|py|sh|sql|csv|webmanifest)$|^\.[\w-]+$/;
const TEST = /\.(test|spec)\.(ts|mjs)$|^tests\//;
/** Records of what was true on their day. They may name what is gone. */
const HISTORY = /^docs\/(decisions|design\/(reviews|proposals)|quality\/load-tests)\//;

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const daysSince = (day, now) => Math.floor((now - Date.parse(day)) / DAY_MS);

/** Every tracked file with its text, or none for a picture. Read once: each search looks at all of them. */
export function repository() {
  const files = new Map();
  for (const path of git('ls-files').split('\n'))
    if (existsSync(join(ROOT, path)))
      files.set(path, TEXT.test(basename(path)) ? readFileSync(join(ROOT, path), 'utf8') : '');
  return files;
}

/** Documents and pictures that no other file names, by their own name or by the folder of pictures they are in */
export function unlinked(files) {
  return [...files.keys()].filter((path) => {
    if (!/^docs\/.*\.(md|png|jpg|svg|webp)$/.test(path) || basename(path) === 'README.md') return false;
    const names = [basename(path)];
    if (!path.endsWith('.md'))
      names.push(basename(path).replace(/(-(day|night))?\.\w+$/, ''), dirname(path).split('/').slice(-2).join('/'));
    return ![...files].some(([other, text]) => other !== path && names.some((name) => text.includes(name)));
  });
}

/** Paths and commands that documents and code comments name and that do not exist */
export function namesNothing(files) {
  const scripts = JSON.parse(files.get('package.json')).scripts;
  const found = [];
  for (const [from, text] of files) {
    if (!from.endsWith('.md') || HISTORY.test(from)) continue;
    for (const [, command] of text.matchAll(/npm run ([a-z][\w:-]*)/g))
      if (!(command in scripts)) found.push(`${from}: npm run ${command}`);
    for (const [, path] of text.matchAll(/`((?:apps|worker|packages|tools|tests|content|docs)\/[\w./-]+\.\w+)`/g))
      if (!files.has(path) && !basename(path).startsWith('.')) found.push(`${from}: ${path}`);
  }
  return [...new Set(found)];
}

/** Commands of package.json that no document, workflow or other command mentions */
export function unmentionedCommands(files) {
  const scripts = JSON.parse(files.get('package.json')).scripts;
  const text = [...files].filter(([path]) => path !== 'package.json' && path !== 'package-lock.json').map(([, t]) => t);
  const all = [...text, ...Object.values(scripts)].join('\n');
  const mentioned = new Set([...all.matchAll(/npm (?:run (?:-s )?)?(\w+(?:[:-]\w+)*)/g)].map(([, name]) => name));
  return Object.keys(scripts).filter((name) => name !== 'prepare' && !mentioned.has(name));
}

/** Decisions still Proposed after two weeks: built and never marked, or dropped and never said */
export function oldProposals(files, now) {
  return [...files]
    .filter(([path, text]) => /^docs\/decisions\/\d{4}-/.test(path) && /^(\*\*Status\.\*\* |\*\*)?Proposed/m.test(text))
    .map(([path, text]) => {
      const [, day, month, year] = text.match(/(\d{1,2}) (\w+) (\d{4})/) ?? [];
      return { path, age: day ? daysSince(`${day} ${month} ${year} UTC`, now) : Infinity };
    })
    .filter(({ age }) => age >= PROPOSED_DAYS)
    .map(({ path, age }) => `${path}: Proposed ${age} days ago`);
}

/** Tests one browser skips, last checked too long ago */
export function oldSkips(now, skips = browserSkips()) {
  return skips
    .filter(({ checked }) => !checked || daysSince(checked, now) >= SKIP_DAYS)
    .map(({ at, reason, checked }) => `${at}: ${reason ?? 'no reason'}, checked ${checked ?? 'never'}`);
}

/** Usage counters explained to the administrator that no app counts any more */
export function silentCounters(files) {
  const code = [...files].filter(([path]) => /^apps\/|^packages\//.test(path) && !TEST.test(path));
  const text = code
    .filter(([path]) => !path.endsWith('usage-notes.ts'))
    .map(([, t]) => t)
    .join('\n');
  // A name can be built from its parts: `display.hz${hz}`
  const counted = (name) =>
    [name, name.replace(/\d+$/, '${'), name.split('.')[0] + '.${'].some((n) => text.includes(n));
  return Object.entries(COUNTER_NOTES)
    .filter(([name, note]) => !counted(name) && !/no longer|before decision|until (decision )?\d/.test(note))
    .map(([name]) => name);
}

/** Design tokens nothing reads */
export function unusedTokens(files) {
  const styles = [...files]
    .filter(([path]) => /^(apps|packages|worker)\//.test(path))
    .map(([, t]) => t)
    .join('\n');
  const read = new Set([...styles.matchAll(/(?:var\(\s*|['"`])(--[\w-]+)/g)].map(([, name]) => name));
  return [
    ...new Set([...files.get('packages/shared/src/tokens.css').matchAll(/^\s*(--[\w-]+):/gm)].map(([, name]) => name))
  ].filter((name) => !read.has(name));
}

/** Copy that reads the same as the English in another language: right for a name, wrong for a sentence */
export function sameAsEnglish(files) {
  const folder = 'apps/learner/src/lib/i18n/';
  const copy = (name) =>
    new Map(
      [...files.get(folder + name).matchAll(/^ {2}(\w+):\s*(['"`])((?:\\.|(?!\2).)*)\2/gm)].map(([, key, , text]) => [
        key,
        text
      ])
    );
  const english = copy('strings.ts');
  return ['pt-br', 'es', 'fr'].flatMap((language) =>
    [...copy(`strings-${language}.ts`)]
      .filter(([key, text]) => english.get(key) === text && /\p{L}+ \p{L}+/u.test(text))
      .map(([key, text]) => `${language} ${key}: ${text}`)
  );
}

/** What may stand between a module's name and its ending */
const MODULE_KINDS = new Set(['svelte', 'spec', 'test', 'config', 'd', 'worker']);

/** Files whose name does not follow the table in AGENTS.md */
export function oddNames(files) {
  return [...files.keys()].filter((path) => {
    const name = basename(path);
    if (!/^(apps|worker\/src|packages|tools|tests)\//.test(path)) return false;
    if (name.endsWith('.svelte')) return !/^[A-Z][A-Za-z0-9]*\.svelte$/.test(name);
    const [stem, ...kinds] = name.split('.');
    if (!['ts', 'mjs'].includes(kinds.pop())) return false;
    return !stem.split('-').every((word) => /^[a-z0-9]+$/.test(word)) || !kinds.every((kind) => MODULE_KINDS.has(kind));
  });
}

/** The pull request that first brought this text to a file, by the number in its commit's title */
const broughtBy = (text, path) =>
  git('log', '--reverse', '--format=%s', `-S${text}`, '--', path).match(/#\d+(?=\)$)/m)?.[0];

/** Fixes in the register whose row still says "this PR", with the number to write once it has merged */
export function unnumberedFixes(files, numberOf = broughtBy) {
  const register = 'docs/quality/regressions.md';
  return [...files.get(register).matchAll(/^\| (R\d+) \|.*\| this PR \|/gm)].map(
    ([, id]) => `${id}: ${numberOf(`| ${id} |`, register) ?? 'not merged yet'}`
  );
}

/** Notes to come back to, left in the code */
export function unfinished(files) {
  return [...files]
    .filter(([path]) => /\.(ts|mjs|svelte|css|py|yml)$/.test(path) && !path.startsWith('tools/quality/leftovers.'))
    .flatMap(([path, text]) =>
      text
        .split('\n')
        .flatMap((line, i) => (/\b(TODO|FIXME|XXX|HACK)\b/.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : []))
    );
}

/** Pictures of the screens older than the screens: the README and the comparison show another app */
export function stalePictures() {
  const last = (...paths) => Number(git('log', '-1', '--format=%ct', '--', ...paths));
  const screens = last('apps/learner/src/screens', 'apps/learner/src/components', 'packages/shared/src/tokens.css');
  const pictures = last('docs/design/rendered');
  const days = Math.floor((screens - pictures) / 86_400);
  return days >= 1
    ? [`docs/design/rendered: ${days} days older than the last change to a screen. npm run render:screens`]
    : [];
}

/** Every search, by the question it answers */
export function leftovers(now = Date.now(), files = repository()) {
  return {
    'Documents and pictures nothing points to': unlinked(files),
    'Paths and commands the documents name and that are gone': namesNothing(files),
    'Commands no document or workflow mentions': unmentionedCommands(files),
    'Decisions left as Proposed': oldProposals(files, now),
    'Skipped tests to check again': oldSkips(now),
    'Promises without a proof': linkProblems(),
    'Usage counters nothing counts': silentCounters(files),
    'Design tokens nothing reads': unusedTokens(files),
    'Copy that equals the English': sameAsEnglish(files),
    'File names outside the naming table': oddNames(files),
    'Fixes without the number of their pull request': unnumberedFixes(files),
    'Notes to come back to': unfinished(files),
    'Pictures older than the screens': stalePictures()
  };
}
