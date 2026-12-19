// This entry point is bundled only for the local test. It has no site bindings.
import worker, { LearnerStore } from '../../../worker/src/index.ts';
import { openSession } from '../../../worker/src/sign-in/sessions.ts';
import { sendToStore } from '../../../worker/src/learner-store/store-client.ts';
import { DAY_MS } from '@fluent/shared/time';
import { notModified } from '../../../worker/src/http.ts';
import { HOUR_INTERVAL } from './profile.mjs';
import { meter } from '../support/action-meter.mjs';

export class MeasuredStore extends LearnerStore {
  constructor(ctx, env) {
    const sql = ctx.storage.sql;
    const queries = [];
    const { DB, counters } = meter(env);
    super(
      {
        blockConcurrencyWhile: ctx.blockConcurrencyWhile.bind(ctx),
        storage: {
          transactionSync: ctx.storage.transactionSync.bind(ctx.storage),
          sync: ctx.storage.sync.bind(ctx.storage),
          setAlarm: ctx.storage.setAlarm.bind(ctx.storage),
          sql: {
            exec(...args) {
              const cursor = sql.exec(...args);
              queries.push(cursor);
              return cursor;
            }
          }
        }
      },
      { ...env, DB }
    );
    this.queries = queries;
    this.counters = counters;
  }

  async fetch(request) {
    // One phone per account. Read each cursor after the Worker has consumed it.
    const result = await super.fetch(request);
    const counts = {
      rowsRead: this.counters.rowsRead,
      rowsWritten: this.counters.rowsWritten,
      storeReads: 0,
      storeWrites: 0
    };
    for (const cursor of this.queries) {
      counts.storeReads += cursor.rowsRead;
      counts.storeWrites += cursor.rowsWritten;
    }
    this.queries.length = this.counters.rowsRead = this.counters.rowsWritten = 0;
    result.headers.set('X-Store-Cost', JSON.stringify(counts));
    return result;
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
        for (const key of ['rowsRead', 'rowsWritten', 'storeReads', 'storeWrites']) counters[key] += counts[key];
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
    counters
  };
}

let sets;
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
    if (path === '/counts') return Response.json({ sample: sets.sample.counters, hour: sets.hour.counters });
    const n = Number(req.headers.get('X-Phone'));
    const { bindings, counters } = n % HOUR_INTERVAL === 0 ? sets.hour : sets.sample;
    counters.requests++;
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
