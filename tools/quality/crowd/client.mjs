// HTTP from the test's phones to the local Worker, with each phone's own cookies and network, and the record the
// report is made from: every request's route, status, time and duration (decision 0263).
import { isDeepStrictEqual } from 'node:util';

/** A share of the requests in flight at once. The rest wait their turn on the test's side, never in a timing. */
function gate(limit) {
  let active = 0;
  const queue = [];
  return {
    async enter() {
      if (active < limit) return void active++;
      await new Promise((resolve) => queue.push(resolve));
    },
    leave() {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}

export function percentile(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export function timings(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const round = (v) => Math.round(v * 10) / 10;
  return {
    count: sorted.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
    max: round(sorted.at(-1) ?? 0)
  };
}

export class Client {
  /** Every request: [route, status, startedAt, ms, account] */
  log = [];

  constructor(origin, run, inFlight) {
    this.origin = origin;
    this.run = run;
    this.gate = gate(inFlight);
  }

  /**
   * One request as `phone` (its cookies, network and account clock). JSON in and out. A request that gets no answer
   * has status 0, as the app's api() sees a lost connection.
   */
  async request(route, path, { phone, body, method = body === undefined ? 'GET' : 'POST' }) {
    await this.gate.enter();
    const headers = {
      Origin: this.origin,
      'X-Run': this.run,
      'X-Network': phone.network,
      'Content-Type': 'application/json',
      'Accept-Language': 'en'
    };
    if (phone.cookies.size) headers.Cookie = [...phone.cookies].map(([k, v]) => k + '=' + v).join('; ');
    if (phone.world?.account) {
      headers['X-Account'] = phone.world.account;
      headers['X-Clock'] = String(phone.world.time);
    }
    const at = Date.now();
    const start = performance.now();
    let status = 0;
    let json = null;
    try {
      const res = await fetch(this.origin + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(60_000)
      });
      status = res.status;
      for (const line of res.headers.getSetCookie()) {
        const [pair] = line.split(';');
        const eq = pair.indexOf('=');
        const name = pair.slice(0, eq);
        if (!name.startsWith('__Host-fluent')) continue;
        if (pair.slice(eq + 1)) phone.cookies.set(name, pair.slice(eq + 1));
        else phone.cookies.delete(name);
      }
      const text = await res.text();
      json = text ? JSON.parse(text) : null;
    } catch {
      status = 0;
    } finally {
      this.gate.leave();
    }
    const ms = performance.now() - start;
    this.log.push([route, status, at, ms, phone.world?.account ?? '']);
    return { status, body: json, at, ms };
  }

  /** Durations and status counts per route, between two times if given */
  routes(from = 0, to = Infinity) {
    const by = new Map();
    for (const [route, status, at, ms] of this.log) {
      if (at < from || at > to) continue;
      const entry = by.get(route) ?? { ms: [], statuses: {} };
      entry.ms.push(ms);
      entry.statuses[status] = (entry.statuses[status] ?? 0) + 1;
      by.set(route, entry);
    }
    return Object.fromEntries([...by].map(([route, e]) => [route, { ...timings(e.ms), statuses: e.statuses }]));
  }
}

/** Counts each difference instead of stopping at the first, and keeps a few for the report */
export function tally() {
  const found = [];
  let checks = 0;
  return {
    check(actual, expected, label) {
      checks++;
      if (isDeepStrictEqual(actual, expected)) return;
      if (Array.isArray(actual) && Array.isArray(expected)) {
        const missing = expected.filter((e) => !actual.includes(e)).slice(0, 2);
        const extra = actual.filter((a) => !expected.includes(a)).slice(0, 2);
        found.push(`${label} (missing ${JSON.stringify(missing)}, extra ${JSON.stringify(extra)})`);
      } else found.push(`${label} (${JSON.stringify(actual)} instead of ${JSON.stringify(expected)})`);
    },
    get checks() {
      return checks;
    },
    found
  };
}
