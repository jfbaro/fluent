// This entry point is bundled only for the crowd test (decision 0263). It wraps the real Worker and adds a few routes
// that only the test can call, with the run's random secret: create accounts, copy a history into the old D1 table,
// restart one learner store or the usage tally, list what a store holds and bring every usage change to D1. None of
// them ships in the Worker.
import worker, { LearnerStore, UsageTally } from '../../../worker/src/index.ts';
import { openSession, SESSION_TTL_MS } from '../../../worker/src/sign-in/sessions.ts';
import { hmac, randomToken } from '../../../worker/src/crypto.ts';
import { settleNow } from '../../../worker/src/usage/usage-tally.ts';

/** The real store, plus a restart and a listing that only the test can ask for */
export class CrowdStore extends LearnerStore {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = ctx;
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/crowd/restart') {
      // The same as an eviction or a deploy: every request in flight fails and the next one starts a new instance
      this.state.abort('crowd restart');
      return new Response(null, { status: 204 });
    }
    if (path === '/crowd/inspect') {
      const sql = this.state.storage.sql;
      const rows = (query) => sql.exec(query).toArray();
      return Response.json({
        batches: rows('SELECT seq,id,changes_count,received_at FROM progress_batches ORDER BY seq'),
        checkpoint: rows('SELECT seq,id FROM checkpoint')[0] ?? null,
        parts: rows('SELECT count(*) AS n FROM checkpoint_parts')[0].n,
        imported: rows('SELECT count(*) AS n FROM imported')[0].n,
        sessions: rows('SELECT count(*) AS n FROM sessions WHERE revoked_at IS NULL')[0].n,
        usage: rows('SELECT install_id,day,revision,data FROM usage_days')
      });
    }
    if (path === '/crowd/wake') {
      // As if its hour had passed: usage changes the tally missed are offered again
      await this.alarm();
      return new Response(null, { status: 204 });
    }
    return super.fetch(request);
  }
}

/** The real tally, plus a restart that only the test can ask for */
export class CrowdTally extends UsageTally {
  constructor(ctx, env) {
    super(ctx, env);
    this.state = ctx;
  }

  async fetch(request) {
    if (new URL(request.url).pathname !== '/crowd/restart') return super.fetch(request);
    this.state.abort('crowd restart');
    return new Response(null, { status: 204 });
  }
}

// Each learner's clock, set per request from X-Account and X-Clock. A learner's phones share one clock
// (tools/quality/support/phones.mjs), so its store sees the days pass as the phones do, and old batches can be
// folded into a checkpoint (decision 0233) during a run of a few minutes.
const clocks = new Map();
let shifted;
function withClocks(env) {
  shifted ??= {
    ...env,
    LEARNERS: {
      idFromName: (name) => ({ name, id: env.LEARNERS.idFromName(name) }),
      get: ({ name, id }) => {
        const store = env.LEARNERS.get(id);
        return {
          fetch(url, init = {}) {
            const headers = new Headers(init.headers);
            if (clocks.has(name)) headers.set('time', String(clocks.get(name)));
            return store.fetch(url, { ...init, headers });
          }
        };
      }
    }
  };
  return shifted;
}

const store = (env, id) => env.LEARNERS.get(env.LEARNERS.idFromName(id));

async function testRoute(path, request, env) {
  const body = path === '/crowd/accounts' || path === '/crowd/legacy' ? await request.json() : null;
  if (path === '/crowd/accounts') {
    // Accounts that signed up before the run, each phone with its own session, opened at the learner's first day
    const statements = body.accounts.map((a) =>
      env.DB.prepare(
        "INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES (?,?,'learner','active',?,?)"
      ).bind(a.id, a.email, a.start, a.start)
    );
    await env.DB.batch(statements);
    const cookies = {};
    for (const a of body.accounts) {
      cookies[a.id] = [];
      for (let i = 0; i < a.phones; i++) {
        if (a.legacy) {
          // A cookie from before the learner stores: only D1 knows it, and the store adopts it on first use (0235)
          const token = randomToken();
          await env.DB.prepare(
            "INSERT INTO sessions(token_mac,user_id,created_at,expires_at,last_seen_at,method) VALUES (?,?,?,?,?,'code')"
          )
            .bind(await hmac(env.SESSION_PEPPER, token), a.id, a.start, a.start + SESSION_TTL_MS, a.start - 7_200_000)
            .run();
          cookies[a.id].push('__Host-fluent_session=' + token);
        } else cookies[a.id].push((await openSession(withClocks(env), a.id, a.start, 'code')).split(';')[0]);
      }
    }
    return Response.json(cookies);
  }
  if (path === '/crowd/legacy') {
    // A history saved before the learner stores existed, exactly as the old Worker kept it in D1
    await env.DB.batch(
      body.batches.map((b) =>
        env.DB.prepare(
          'INSERT INTO progress_batches(user_id,seq,id,v,received_at,changes_count,changes) VALUES (?,?,?,?,?,?,?)'
        ).bind(body.id, b.seq, b.id, b.v, b.received_at, b.changes_count, b.changes)
      )
    );
    return Response.json({ saved: body.batches.length });
  }
  if (path === '/crowd/restart-tally') {
    await env.USAGE_TALLY.get(env.USAGE_TALLY.idFromName('tally'))
      .fetch('https://tally/crowd/restart')
      .catch(() => undefined);
    return new Response(null, { status: 204 });
  }
  if (path === '/crowd/settle') {
    await settleNow(env);
    return new Response(null, { status: 204 });
  }
  const id = new URL(request.url).searchParams.get('id');
  if (path === '/crowd/session') {
    // A phone signing in after the run, to restore what the account holds
    const cookie = await openSession(withClocks(env), id, Date.now(), 'code');
    return Response.json({ cookie: cookie.split(';')[0] });
  }
  if (path === '/crowd/restart') {
    await store(env, id)
      .fetch('https://learner/crowd/restart')
      .catch(() => undefined);
    return new Response(null, { status: 204 });
  }
  if (path === '/crowd/inspect' || path === '/crowd/wake') return store(env, id).fetch('https://learner' + path);
  return new Response(null, { status: 404 });
}

export default {
  async fetch(req, env, ctx) {
    if (req.headers.get('X-Run') !== env.RUN) return new Response(null, { status: 403 });
    const path = new URL(req.url).pathname;
    if (path.startsWith('/crowd/')) return testRoute(path, req, env);
    const request = new Request(req);
    // Each phone its own network, as people sign in from their own homes and phones
    request.headers.set('CF-Connecting-IP', req.headers.get('X-Network') ?? '10.0.0.1');
    const account = req.headers.get('X-Account');
    if (account && req.headers.has('X-Clock')) clocks.set(account, Number(req.headers.get('X-Clock')));
    for (const name of ['X-Run', 'X-Network', 'X-Account', 'X-Clock']) request.headers.delete(name);
    return worker.fetch(request, withClocks(env), ctx);
  },
  scheduled: (controller, env, ctx) => worker.scheduled(controller, withClocks(env), ctx)
};
