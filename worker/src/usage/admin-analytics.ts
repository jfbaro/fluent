/** Anonymous Admin counts (0237). Analytics Engine may drop a write or sample a
 * query. Only a whole snapshot matching the committed digest can stand in for
 * D1. Replacements written since that snapshot win, including empty groups. */
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { randomId, sha256Hex } from '../crypto.ts';
import type { Env } from '../env.ts';
import { fromBase64, toBase64 } from '@fluent/shared/bytes';

type Scope = 'overview' | 'usage';
export type CountGroup = { kind: string; day: string; counts: string };
const PART_BYTES = 11_250; // 15,000 ASCII bytes after base64, below the 16 KiB blob limit
const MAX_PARTS = 120; // both scopes together stay under 250 writes per invocation

function configured(env: Env) {
  return (
    env.ADMIN_ANALYTICS &&
    env.ANALYTICS_TOKEN &&
    /^[a-f0-9]{32}$/.test(env.ANALYTICS_ACCOUNT_ID ?? '') &&
    (env.ADMIN_DATASET === 'fluent_admin' || env.ADMIN_DATASET === 'fluent_staging_admin')
  );
}

function groups(db: D1Database, scope: Scope, from: string, changes: boolean) {
  // Only fixed SQL fragments. All values, including the UTC window, are bound.
  const filter =
    scope === 'overview'
      ? "kind='overview'"
      : "(kind='signup' OR (kind IN ('day','phone','active','sharing') AND day>=?))";
  const query = db.prepare(
    `SELECT kind,day,counts FROM admin_counts ${changes ? 'INDEXED BY admin_counts_by_change WHERE dirty=1 AND ' : 'WHERE '}${filter}`
  );
  return scope === 'usage' ? query.bind(from) : query;
}

async function encode(rows: CountGroup[]) {
  const stream = new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += PART_BYTES) parts.push(toBase64(bytes.subarray(i, i + PART_BYTES)));
  return parts;
}

/** Capture and clear change flags in one transaction. A crash leaves the
 * fallback intact. An older tick cannot commit over a newer snapshot. */
export async function prepareAnalytics(env: Env, now: number) {
  if (!configured(env)) return;
  const db = env.DB;
  for (const scope of ['overview', 'usage'] as const) {
    const id = randomId();
    const [, snapshot] = await db.batch([
      db.prepare('INSERT OR REPLACE INTO admin_snapshots(scope,id,digest) VALUES(?,?,NULL)').bind(scope, id),
      groups(db, scope, utcDay(now - 89 * DAY_MS), false),
      db.prepare(
        scope === 'overview'
          ? "UPDATE admin_counts SET dirty=0 WHERE dirty=1 AND kind='overview'"
          : "UPDATE admin_counts SET dirty=0 WHERE dirty=1 AND kind<>'overview'"
      )
    ]);
    const parts = await encode(snapshot!.results as CountGroup[]);
    if (parts.length > MAX_PARTS) continue;
    const digest = await sha256Hex(parts.join(''));
    for (const [part, body] of parts.entries())
      env.ADMIN_ANALYTICS!.writeDataPoint({ indexes: [scope], doubles: [now, part], blobs: [body] });
    await db.prepare('UPDATE admin_snapshots SET digest=? WHERE scope=? AND id=?').bind(digest, scope, id).run();
  }
}

type Part = { part: number; body: string; at: number; sampling: number };
async function readParts(env: Env, scope: Scope) {
  // The SQL API accepts only query text. These are the only two deployed
  // identifiers and two literal predicates. No request value enters SQL.
  const source = env.ADMIN_DATASET === 'fluent_admin' ? 'fluent_admin' : 'fluent_staging_admin';
  const filter = scope === 'overview' ? "index1='overview'" : "index1='usage'";
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${env.ANALYTICS_ACCOUNT_ID}/analytics_engine/sql`,
    {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(1500),
      headers: { Authorization: `Bearer ${env.ANALYTICS_TOKEN}` },
      body: `SELECT double2 AS part, argMax(blob1,double1) AS body, max(double1) AS at, max(_sample_interval) AS sampling
          FROM ${source} WHERE ${filter} AND timestamp >= NOW() - INTERVAL '1' DAY
          GROUP BY double2 ORDER BY double2 LIMIT 120 FORMAT JSON`
    }
  );
  if (!response.ok) return;
  const { data } = await response.json<{ data: Part[] }>();
  if (!Array.isArray(data) || !data.length || data.length > MAX_PARTS) return;
  // A previous, larger snapshot can leave extra part numbers.
  const latest = data.filter((p) => p.at === data[0]!.at);
  if (latest.some((p, i) => Number(p.part) !== i || Number(p.sampling) !== 1 || typeof p.body !== 'string')) return;
  const body = latest.map((p) => p.body).join('');
  return { body, digest: await sha256Hex(body) };
}

export async function adminCounts(env: Env, scope: Scope, from = '') {
  const db = env.DB;
  if (configured(env)) {
    try {
      const parts = await readParts(env, scope);
      if (parts) {
        const [head, changes] = await db.batch([
          db.prepare('SELECT digest FROM admin_snapshots WHERE scope=?').bind(scope),
          groups(db, scope, from, true)
        ]);
        if ((head!.results[0] as { digest: string | null } | undefined)?.digest === parts.digest) {
          const bytes = fromBase64(parts.body);
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          const snapshot = await new Response(stream).json<CountGroup[]>();
          const rows = new Map<string, CountGroup>();
          for (const r of [...snapshot, ...(changes!.results as CountGroup[])])
            if (r.kind === 'signup' || r.day >= from) rows.set(r.kind + ':' + r.day, r);
          return { rows: [...rows.values()], source: 'analytics-engine' };
        }
      }
    } catch {
      // Never log the bearer token or the response. The aggregate rows survive a failed query.
    }
  }
  return { rows: (await groups(db, scope, from, false).all<CountGroup>()).results, source: 'd1' };
}
