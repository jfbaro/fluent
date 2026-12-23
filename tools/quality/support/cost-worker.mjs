/**
 * A local Worker with seeded D1 and R2 for the cost tests (decisions 0203 and 0244): migrations, learners, an admin and
 * a history big enough that a scan across accounts costs more than an indexed lookup.
 */
import { learnerStores } from './learner-store.mjs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import worker from '../../../worker/src/index.ts';
import { settleNow } from '../../../worker/src/usage/usage-tally.ts';
import { releaseClips } from '../../release/clips.mjs';
import { fixtureEnv } from '../../audio/audio-folders.mjs';
import { meter } from './action-meter.mjs';

const { getPlatformProxy, unstable_splitSqlQuery } = createRequire(
  new URL('../../../worker/package.json', import.meta.url)
)('wrangler');

export function buildFixture() {
  execFileSync('npm', ['run', 'build'], { env: { ...process.env, ...fixtureEnv(process.cwd()) }, stdio: 'inherit' });
}

/** Every migration, in order, on a fresh local D1 */
export async function migrate(DB) {
  for (const file of readdirSync('worker/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync('worker/migrations/' + file, 'utf8').replace(/--.*$/gm, '');
    // Use the same trigger boundaries as Wrangler when a body has several statements.
    for (const statement of unstable_splitSqlQuery(sql)) await DB.prepare(statement).run();
  }
}

export async function seed({ DB, OBJECTS }, learners, admin = 0) {
  await migrate(DB);
  for (let first = 1; first <= learners; first += 1000) {
    await DB.prepare(
      `WITH RECURSIVE ids(n) AS (SELECT CAST(?1 AS INTEGER) UNION ALL SELECT n+1 FROM ids WHERE n<?2)
      INSERT INTO users(id,email,role,status,created_at,updated_at)
      SELECT 'phone'||n,'phone'||n||'@example.com',CASE WHEN n=?3 THEN 'admin' ELSE 'learner' END,'active',n,n FROM ids`
    )
      .bind(first, Math.min(first + 999, learners), admin)
      .run();
  }
  const release = JSON.parse(readFileSync('build/release/release.json', 'utf8'));
  const html = release.objects.find((o) => o.key === release.htmlKey);
  const files = release.objects.map((o) => ({ ...o, path: 'build/release/objects/' + o.key }));
  for (const f of [...files, ...releaseClips(process.cwd(), fixtureEnv(process.cwd()))]) {
    await OBJECTS.put(f.key, readFileSync(f.path), { customMetadata: { sha256: f.sha256 } });
  }
  await DB.prepare(
    'INSERT INTO publications(generation,release_id,html_key,html_sha256,manifest_key,published_at,published_by) VALUES (1,?,?,?,?,0,?)'
  )
    .bind(release.releaseId, html.key, html.sha256, release.manifestKey, 'fixture')
    .run();
}

async function seedActionHistory(DB) {
  // A scan across other accounts must cost more than one indexed lookup.
  await DB.prepare(
    `INSERT INTO progress_batches(user_id,seq,id,v,received_at,changes_count,changes)
    SELECT id,1,'fixture-batch-01',1,0,0,'[]' FROM users WHERE id <> 'phone1'`
  ).run();
}

/** No real credentials, persistent state, outbound destinations or production bindings. */
export async function withWorker(run) {
  const local = await getPlatformProxy({
    configPath: fileURLToPath(new URL('./cost-worker.json', import.meta.url)),
    persist: false,
    remoteBindings: false
  });
  const { DB, OBJECTS } = local.env;
  const errors = [];
  let workerRequests = 0;
  let origin, active, started;
  const pending = new Set();
  const env = {
    SESSION_PEPPER: 'session'.repeat(5),
    OTP_PEPPER: 'otp'.repeat(12),
    OTP_DELIVERY: 'admin-relay',
    GOOGLE_CLIENT_ID: 'fixture',
    GOOGLE_CLIENT_SECRET: 'fixture',
    ASSETS: {
      fetch: async (req) =>
        new URL(req.url).pathname === '/sw.js'
          ? new Response(readFileSync('build/worker-assets/sw.js'), { headers: { 'content-type': 'text/javascript' } })
          : new Response(null, { status: 404 })
    }
  };
  // The stores and the usage tally charge the action that is being measured
  const objects = {
    ...env,
    get DB() {
      return active?.DB ?? DB;
    }
  };
  env.LEARNERS = learnerStores(objects);
  env.USAGE_TALLY = objects.USAGE_TALLY;
  async function handle(req, res) {
    if ('http://' + req.headers.host !== origin || !active) {
      res.writeHead(400).end();
      return;
    }
    if (req.url === '/sw.js') workerRequests++;
    const action = active;
    action.counters.requests++;
    const body = [];
    for await (const part of req) body.push(part);
    const request = new Request(origin + req.url, {
      method: req.method,
      headers: req.headers,
      body: body.length ? Buffer.concat(body) : undefined
    });
    const tasks = [];
    const response = await worker.fetch(request, { ...env, ...action }, { waitUntil: (p) => tasks.push(p) });
    if (response.status >= 500)
      errors.push(new Error('Worker returned ' + response.status + ' for ' + new URL(request.url).pathname));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    await Promise.all(tasks);
  }
  const server = createServer((req, res) => {
    if (!pending.size) started = process.cpuUsage();
    const current = handle(req, res)
      .catch((error) => {
        errors.push(error);
        res.destroy();
      })
      .finally(() => {
        pending.delete(current);
        if (!pending.size && active) {
          const cpu = process.cpuUsage(started);
          active.counters.cpuMs += (cpu.user + cpu.system) / 1000;
        }
      });
    pending.add(current);
  });
  try {
    await seed({ DB, OBJECTS }, 1000, 1000);
    await seedActionHistory(DB);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    const results = {};
    async function measure(name, step) {
      if (results[name]) throw Error('Duplicate action ' + name);
      active = meter({ DB, OBJECTS });
      results[name] = active.counters;
      await step();
      while (pending.size) await Promise.all(pending);
      // Usage waits in the tally for up to ten minutes (0570). Its share of the action belongs to the action.
      await settleNow(env);
      // The Admin session created between journeys is fixture setup. A store also
      // looks up its D1 binding here, so never charge it to the previous action.
      active = undefined;
      if (errors.length) throw errors[0];
    }
    await run({ measure, origin, DB, env, workerRequests: () => workerRequests });
    return results;
  } finally {
    env.LEARNERS.close();
    server.close();
    server.closeAllConnections();
    await local.dispose();
  }
}
