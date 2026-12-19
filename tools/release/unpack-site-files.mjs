#!/usr/bin/env node
/**
 * On GitHub (.github/workflows/promote.yml, decision 0081): writes the site files out of the FLUENT_SITE_FILES secret
 * into .fluent/, after telling GitHub to mask each private value in the rest of the run's log. The repository is
 * public, and so are its logs, and Wrangler prints a Worker's variables when it deploys.
 */
import { privateValues, unpackSiteFiles } from './site-files.mjs';
import { ROOT } from '../local-files.mjs';

const secret = process.env.FLUENT_SITE_FILES;
if (!secret) {
  console.error('GitHub has no site files for production: run npm run setup:promote on the Mac.');
  process.exit(1);
}
const files = JSON.parse(Buffer.from(secret, 'base64').toString('utf8'));
for (const value of privateValues(files)) console.log(`::add-mask::${value}`);
unpackSiteFiles(ROOT, secret);
console.log(`Wrote ${Object.keys(files).length} site files.`);
