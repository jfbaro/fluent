/**
 * The site files: what this computer keeps in .fluent/ for each copy of Fluent (sites.mjs), which a deploy needs
 * besides the Cloudflare sign-in: each site's Wrangler configuration, deployment record and publish token. Nothing
 * else in .fluent/ is read.
 *
 * The publish to production on GitHub (decision 0081) holds a copy of them as one secret of the "production"
 * environment, FLUENT_SITE_FILES. Every command that changes them on the Mac records their digest on staging
 * (record kind site-files), so the run on GitHub refuses a copy older than the files the Mac has: it would put back
 * settings the Mac has changed since.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { SITES, siteOf } from './sites.mjs';

/** Each site's files, by their path under the checkout */
function siteFilePaths(root) {
  return Object.keys(SITES).flatMap((name) => {
    const site = siteOf({ staging: name === 'staging' });
    return [site.config(root), site.deploymentFile(root), site.tokenFile(root)];
  });
}

/** The site files as { 'path under the checkout': contents }, in a fixed order */
export function readSiteFiles(root) {
  const files = {};
  for (const path of siteFilePaths(root)) {
    if (!existsSync(path)) throw new Error(`${relative(root, path)} is missing: set both sites up on this computer`);
    files[relative(root, path)] = readFileSync(path, 'utf8');
  }
  return files;
}

/** One digest of every site file, names and contents */
export function siteFilesDigest(files) {
  const hash = createHash('sha256');
  for (const [name, text] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b)))
    hash.update(`${name}\n${text.length}\n${text}`);
  return hash.digest('hex');
}

/** The secret GitHub keeps: the files as base64 JSON, one line */
export const packSiteFiles = (files) => Buffer.from(JSON.stringify(files)).toString('base64');

/** Writes the files out of that secret under the checkout (on GitHub), each only where a site file belongs */
export function unpackSiteFiles(root, secret) {
  const files = JSON.parse(Buffer.from(secret, 'base64').toString('utf8'));
  const allowed = new Set(siteFilePaths(root).map((path) => relative(root, path)));
  for (const [name, text] of Object.entries(files)) {
    if (!allowed.has(name)) throw new Error(`${name} is not a site file`);
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, { mode: 0o600 });
  }
  return files;
}

/** Fields of a deployment record that name the owner, an account or a key */
const PRIVATE_FIELDS = ['owner', 'sender', 'd1Id', 'googleClientId', 'turnstileSiteKey', 'vapidPublicKey'];

/**
 * The values in the site files that must never show in a public log on GitHub (the repository is public, and so are
 * its workflow logs): publish tokens, the owner's address, the Worker's variables, database ids.
 */
export function privateValues(files) {
  const values = [];
  for (const [name, text] of Object.entries(files)) {
    if (name.endsWith('token')) {
      values.push(text.trim());
      continue;
    }
    const json = JSON.parse(text);
    if (name.endsWith('.jsonc')) {
      values.push(...Object.values(json.vars ?? {}), ...(json.d1_databases ?? []).map((db) => db.database_id));
    } else values.push(...PRIVATE_FIELDS.map((field) => json[field]));
  }
  return [...new Set(values.filter((value) => typeof value === 'string' && value.length >= 8))];
}
