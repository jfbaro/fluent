/**
 * Which catalog a build reads (0512). The published one is content/catalog/catalog.csv. The browser tests build from
 * tests/fixtures/catalog.csv, a copy that stays as it is when expressions are added, corrected or removed, so new
 * content never changes what a journey sees. FLUENT_CATALOG names another file.
 */
import { join, resolve } from 'node:path';

export const catalogFile = (root, env = process.env) =>
  env.FLUENT_CATALOG ? resolve(env.FLUENT_CATALOG) : join(root, 'content/catalog/catalog.csv');

/** The fixed catalog of the browser tests; FLUENT_REAL_CATALOG=1 (npm run test:catalog) keeps the published one */
export const fixtureCatalogEnv = (root, env = process.env) =>
  env.FLUENT_REAL_CATALOG ? {} : { FLUENT_CATALOG: join(root, 'tests/fixtures/catalog.csv') };
