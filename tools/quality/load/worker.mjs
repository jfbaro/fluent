// This entry point is bundled only for the local test. It has no site bindings.
import worker, { LearnerStore, UsageTally } from '../../../worker/src/index.ts';
import { openSession } from '../../../worker/src/sign-in/sessions.ts';
import { sendToStore } from '../../../worker/src/learner-store/store-client.ts';
import { settleNow } from '../../../worker/src/usage/usage-tally.ts';
import { DAY_MS } from '@fluent/shared/time';
import { notModified } from '../../../worker/src/http.ts';
import { HOUR_INTERVAL } from './profile.mjs';
import { meter } from '../support/action-meter.mjs';

const COSTS = ['rowsRead', 'rowsWritten', 'storeReads', 'storeWrites'];

/** An object's own state and bindings, and `spent`: the rows it used in D1 and in its SQLite since the last ask */
function metered(ctx, env) {
  const cursors = [];
  let alarms = 0;
  const { DB, counters } = meter(env);
  const over = (target, own) =>
    new Proxy(target, {
      get: (_, name) => own[name] ?? (typeof target[name] === 'function' ? target[name].bind(target) : target[name])
    });
  const storage = over(ctx.storage, {
    sql: {
      exec(...args) {
        const cursor = ctx.storage.sql.exec(...args);
        cursors.push(cursor);
        return cursor;
      }
    },
    // Cloudflare counts an alarm that is set as one row written
    setAlarm(at) {
      alarms++;
      return ctx.storage.setAlarm(at);
    }
  });
  return {
    state: over(ctx, { storage }),
    env: { ...env, DB },
    spent() {
      const spent = {
        rowsRead: counters.rowsRead,
        rowsWritten: counters.rowsWritten,
        storeReads: cursors.reduce((n, c) => n + c.rowsRead, 0),
        storeWrites: cursors.reduce((n, c) => n + c.rowsWritten, alarms)
      };
      cursors.length = alarms = counters.rowsRead = counters.rowsWritten = 0;
      return spent;
    }
  };
}

export class MeasuredStore extends LearnerStore {
  constructor(ctx, env) {
    const own = metered(ctx, env);
    super(own.state, own.env);
    this.spent = own.spent;
  }

  async fetch(request) {
    // One phone per account. Read each cursor after the Worker has consumed it.
    const result = await super.fetch(request);
    result.headers.set('X-Store-Cost', JSON.stringify(this.spent()));
    return result;
  }
}

/** The tally works for every phone at once, so it adds up its own cost until the test asks for it */
export class MeasuredTally extends UsageTally {
  constructor(ctx, env) {
    const own = metered(ctx, env);
    super(own.state, own.env);
    this.spent = own.spent;
    this.requests = 0;
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/cost')
      return Response.json({ ...this.spent(), storeRequests: this.requests });
    this.requests++;
    return super.fetch(request);
  }
}

function measured(env) {
  const { DB, OBJECTS, counters } = meter(env);
  delete counters.cpuMs;
  Object.assign(counters, { storeRequests: 0, storeReads: 0, storeWrites: 0, storeMs: 0 });
  const LEARNERS = {
    idFromName: (name) => env.LEARNERS.idFromName(name),
    get: (id) => ({
      async fetch(...args) {
        counters.storeRequests++;
        const start = Date.now();
        const result = await env.LEARNERS.get(id).fetch(...args);
        counters.storeMs += Date.now() - start;
        const counts = JSON.parse(result.headers.get('X-Store-Cost'));
        for (const key of COSTS) counters[key] += counts[key];
        return result;
      }
    })
  };
  return {
    bindings: {
      ...env,
      DB,
      OBJECTS,
      LEARNERS,
      ASSETS: {
        fetch: async (request) =>
          notModified(request, '"local-sw"')
            ? new Response(null, { status: 304 })
            : new Response(env.SW, { headers: { 'Content-Type': 'text/javascript' } })
      }
    },
    counters,
    uploads: 0
  };
}

let sets;

/** Both groups' costs. What the tally spent is shared out by how many uploads each group sent. */
async function countsNow(env) {
  await settleNow(env);
  const tally = env.USAGE_TALLY.get(env.USAGE_TALLY.idFromName('tally'));
  const spent = await (await tally.fetch('https://tally/cost')).json();
  const { sample, hour } = sets;
  for (const key of [...COSTS, 'storeRequests']) {
    const share = Math.round((spent[key] * hour.uploads) / (sample.uploads + hour.uploads));
    hour.counters[key] += share;
    sample.counters[key] += spent[key] - share;
  }
  return { sample: sample.counters, hour: hour.counters };
}

export default {
  async fetch(req, env, ctx) {
    if (req.headers.get('X-Run') !== env.RUN) return new Response(null, { status: 403 });
    const path = new URL(req.url).pathname;
    if (path === '/prepare') {
      const { first, last } = await req.json();
      const sessions = await Promise.all(
        Array.from({ length: last - first + 1 }, async (_, i) => {
          const id = 'phone' + (first + i);
          const cookie = await openSession(env, id, Date.now() - DAY_MS, 'code');
          const ready = await sendToStore(env, id, 'copy');
          if (!ready.ok) throw Error('Could not initialise learner');
          return cookie.split(';')[0];
        })
      );
      return Response.json(sessions);
    }
    if (path === '/' && !req.headers.has('X-Phone')) return worker.fetch(req, env, ctx);
    sets ??= { sample: measured(env), hour: measured(env) };
    if (path === '/counts') return Response.json(await countsNow(env));
    const n = Number(req.headers.get('X-Phone'));
    const group = n % HOUR_INTERVAL === 0 ? sets.hour : sets.sample;
    const { bindings, counters } = group;
    counters.requests++;
    if (path === '/api/v1/usage') group.uploads++;
    const request = new Request(req);
    request.headers.set('CF-Connecting-IP', '10.' + [n >> 16, (n >> 8) & 255, n & 255].join('.'));
    const response = await worker.fetch(request, bindings, ctx);
    if (path === '/api/v1/auth/request' && response.ok) {
      // Local relay only. Reading the test mailbox is outside the Worker's cost.
      const code = await env.DB.prepare('SELECT relay_code FROM otp_challenges WHERE user_id=?')
        .bind('phone' + n)
        .first('relay_code');
      if (code) response.headers.set('X-Relay', code);
    }
    return response;
  }
};
