// A temporary Worker in Cloudflare's own runtime (workerd, through Miniflare) on loopback, with fresh D1, R2 and
// SQLite learner stores under `dir`. The load test (0244) and the crowd test (0263) start the Worker this way. Neither
// takes a remote target or a site credential, and every outside request goes to `outbound` instead of the network.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from 'esbuild';
import { CERTIFICATES_LEFT_OUT } from '../../release/sites.mjs';

const require = createRequire(import.meta.url);
const workerRequire = createRequire(new URL('../../../worker/package.json', import.meta.url));
const { Miniflare, convertV4MiniflareOptions } = createRequire(workerRequire.resolve('wrangler'))('miniflare');

/** The sites' compatibility date, so the test runs the runtime the sites run (0262) */
export const COMPATIBILITY_DATE = require('./cost-worker.json').compatibility_date;

/** One ES module with the Worker and its test entry point, without the certificate code the sites leave out (0536) */
export async function bundleWorker(entry) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    write: false,
    alias: CERTIFICATES_LEFT_OUT
  });
  return result.outputFiles[0].text;
}

/**
 * `store` and `tally` name the classes the entry point exports for the learner stores and the usage tally. `outbound`
 * answers every request the Worker makes to another host. The same `dir` and `port` start the same Worker again with
 * everything it saved (a restart).
 */
export function startLocalWorker({ dir, script, bindings, store, tally, outbound, port = 0 }) {
  return new Miniflare(
    convertV4MiniflareOptions({
      host: '127.0.0.1',
      port,
      cf: false,
      resourcePersistencePath: join(dir, 'state'),
      unsafeRegisterWorker: false,
      compatibilityDate: COMPATIBILITY_DATE,
      script,
      modules: true,
      bindings,
      d1Databases: ['DB'],
      r2Buckets: ['OBJECTS'],
      durableObjects: {
        LEARNERS: { className: store, useSQLite: true },
        USAGE_TALLY: { className: tally, useSQLite: true }
      },
      outboundService: outbound
    })
  );
}
