#!/usr/bin/env node
/**
 * Size budgets for what a phone downloads and for the Worker, read from the production build (`npm run build` first).
 * Scripts, styles and the service worker are measured gzipped, as they travel; fonts and the offline release (every
 * object the learner needs before it studies with no network) as stored, and the Worker as Cloudflare compiles it each
 * time it starts a copy (decision 0536). A `page` budget counts the scripts that page loads
 * before it starts (its module script and the modules it preloads), so screens loaded later, such as Listen, do not
 * count against the first card. `plusLargestOf` adds the largest of the files it names, for a script the page loads
 * before it starts that depends on the phone: the interface language's copy (decision 0083). Budgets are in
 * tools/quality/budgets.json, in KB (1,000 bytes). Raising one is a choice to state in the pull request.
 *
 *   node tools/quality/bundle-size.mjs
 */
import { appendFileSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from '../../tests/support/fluent.ts';

/** The scripts a built page loads at once: its module scripts and preloaded modules, as paths from the root */
function launchScripts(page) {
  const html = readFileSync(join(ROOT, page), 'utf8');
  const srcs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="modulepreload"[^>]*\shref)="\/([^"]+\.js)"/g)];
  return srcs.map((m) => join(dirname(page), m[1]));
}

const budgets = JSON.parse(readFileSync(join(ROOT, 'tools/quality/budgets.json'), 'utf8')).bundle;
const kb = (bytes) => Math.round(bytes / 100) / 10;
const rows = [];
/** The same rows with the exact share used, for the weekly report */
const shares = [];
const failures = [];

for (const [name, b] of Object.entries(budgets)) {
  let bytes;
  let files;
  if (b.release) {
    const release = JSON.parse(readFileSync(join(ROOT, b.release), 'utf8'));
    bytes = release.requiredBytes;
    files = release.objects.length;
  } else {
    const paths = b.page ? launchScripts(b.page) : globSync(b.files, { cwd: ROOT });
    if (!paths.length) failures.push(`${name}: no files match ${b.page ?? b.files} (run npm run build first)`);
    const size = (p) => {
      const data = readFileSync(join(ROOT, p));
      return b.gzipKb ? gzipSync(data, { level: 9 }).length : data.length;
    };
    files = paths.length;
    bytes = paths.reduce((sum, p) => sum + size(p), 0);
    if (b.plusLargestOf) {
      const extra = globSync(b.plusLargestOf, { cwd: ROOT }).map(size);
      if (!extra.length) failures.push(`${name}: no files match ${b.plusLargestOf} (run npm run build first)`);
      bytes += Math.max(0, ...extra);
      files += 1;
    }
  }
  const limit = b.gzipKb ?? b.kb;
  const unit = b.gzipKb ? 'KB gzipped' : 'KB';
  rows.push({
    budget: name,
    files,
    size: `${kb(bytes)} ${unit}`,
    limit: `${limit} ${unit}`,
    used: `${Math.round((bytes / 1000 / limit) * 100)}%`
  });
  shares.push({ ...rows.at(-1), used: bytes / 1000 / limit });
  if (bytes / 1000 > limit) failures.push(`${name}: ${kb(bytes)} ${unit} is over its budget of ${limit} ${unit}`);
}

console.table(rows);
writeFileSync(join(ROOT, 'build/bundle-size.json'), JSON.stringify(shares));
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [
    '### Bundle size',
    '',
    '| What | Files | Size | Budget | Used |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${r.budget} | ${r.files} | ${r.size} | ${r.limit} | ${r.used} |`),
    '',
    failures.length ? failures.map((f) => `- **${f}**`).join('\n') : 'Every budget holds.',
    ''
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n'));
}
if (failures.length) {
  console.error(`\nOver budget (tools/quality/budgets.json):\n${failures.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('Every size budget holds.');
