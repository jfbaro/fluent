/** Runs SQL on a D1 database through Wrangler and returns the rows (about a second a call; use sparingly). */
import { execFileSync } from 'node:child_process';

/**
 * @param {{ root: string, config: string, local?: boolean }} database the Wrangler configuration naming it, and
 *   whether it is the local development copy (`npm run dev`) rather than the one on Cloudflare
 * @param {string} sql
 * @returns {Record<string, unknown>[]}
 */
export function d1Rows({ root, config, local = false }, sql) {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', local ? '--local' : '--remote', '--json', '--config', config, '--command', sql],
    {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }
    }
  );
  return JSON.parse(out)[0]?.results ?? [];
}
