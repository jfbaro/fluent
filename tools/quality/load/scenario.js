/**
 * The k6 scenario of a load test (decision 0244): each virtual learner signs in, studies, syncs and reads as the
 * profile says; it runs inside k6, not Node.
 */
import http from 'k6/http';
import { SharedArray } from 'k6/data';
import { Counter, Trend } from 'k6/metrics';
import execution from 'k6/execution';
import { profile, batch } from './profile.mjs';

const { port, run, etag, clips, learners, day, format, usage, sample } = JSON.parse(open(__ENV.FIXTURE));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid local port');
const origin = 'http://127.0.0.1:' + port;
const sessions = new SharedArray('phones', () => open(__ENV.SESSIONS).trim().split('\n'));
const errors = new Counter('errors');
const serverErrors = new Counter('server_errors');
const routes = ['update', 'script', 'account', 'sign_in', 'sync', 'clip', 'usage'];
const latency = Object.fromEntries(routes.map((key) => [key, new Trend(key + '_ms', true)]));

export const options = {
  scenarios: { day: { executor: 'shared-iterations', vus: 16, iterations: learners, maxDuration: '24h' } },
  maxRedirects: 0,
  summaryTrendStats: ['count', 'p(50)', 'p(95)', 'p(99)', 'max'],
  systemTags: ['status', 'name', 'method', 'scenario', 'expected_response']
};

export default function () {
  const n = execution.scenario.iterationInTest + 1;
  const plan = profile(n, sample);
  const accountId = 'phone' + n;
  const cookies = plan.signIn ? {} : { '__Host-fluent_session': sessions[n - 1].split('=')[1] };
  const now = Date.now();

  function request(route, path, body, verify, conditional = false) {
    const headers = { Origin: origin, 'X-Run': run, 'X-Phone': String(n), 'Content-Type': 'application/json' };
    if (conditional) headers['If-None-Match'] = route === 'script' ? '"local-sw"' : etag;
    const response = http.request(body ? 'POST' : 'GET', origin + path, body ? JSON.stringify(body) : null, {
      cookies,
      headers,
      tags: { name: route },
      timeout: '10s'
    });
    latency[route].add(response.timings.duration);
    let valid = response.status === (conditional ? 304 : 200);
    if (valid && verify) {
      try {
        valid = verify(response.json(), response);
      } catch {
        valid = false;
      }
    }
    errors.add(valid ? 0 : 1);
    serverErrors.add(response.status >= 500 ? 1 : 0);
    if (!valid) return null;
    for (const name of Object.keys(response.cookies)) cookies[name] = response.cookies[name][0].value;
    return response;
  }

  if (plan.signIn) {
    const email = accountId + '@example.com';
    const sent = request('sign_in', '/api/v1/auth/request', { email }, (v, r) => v.accepted && !!r.headers['X-Relay']);
    if (
      !sent ||
      !request(
        'sign_in',
        '/api/v1/auth/verify',
        { email, code: sent.headers['X-Relay'] },
        (v) => v.user.id === accountId
      )
    )
      return;
  }
  for (let i = 0; i < plan.launches; i++) {
    request('update', '/', null, null, true);
    request('script', '/sw.js', null, null, true);
    request('script', '/sw.js', null, null, true);
    if (!i && !request('account', '/api/v1/me', null, (v) => v.user.id === accountId)) return;
  }
  let cursorId = null;
  for (let round = 0; round <= plan.pushes; round++) {
    const push = round ? [batch(n, round, plan, day, now)] : [];
    const id = push[0]?.id ?? null;
    const saved = request(
      'sync',
      '/api/v1/progress/sync',
      { format, accountId, cursor: Math.max(0, round - 1), cursorId, push },
      (v) =>
        !v.reset &&
        !v.more &&
        v.cursor === round &&
        v.stored.length === push.length &&
        (!round || (v.stored[0].id === id && v.stored[0].seq === round && v.cursorId.startsWith(id + '@')))
    );
    if (!saved) return;
    cursorId = saved.json().cursorId;
    for (let i = round; i < plan.clips; i += plan.pushes + 1) request('clip', clips[(n * 7919 + i) % clips.length]);
  }
  const data = {
    ...usage,
    context: { ...usage.context, platform: n % 233 < 127 ? 'ios' : n % 233 < 229 ? 'android' : 'other' },
    counters: {
      ...usage.counters,
      'launch.count': plan.launches,
      'session.count': plan.launches,
      'session.activeMs': plan.ratings * 24000,
      'screen.study': plan.launches,
      'study.reveal': plan.ratings,
      'reveal.tap': plan.ratings,
      'rate.knew': plan.ratings
    }
  };
  const installId = '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  request(
    'usage',
    '/api/v1/usage',
    { accountId, installId, days: [{ day, revision: 1, data }] },
    (v) => v.accepted.length === 1 && v.accepted[0].day === day && v.accepted[0].revision === 1
  );
}

export function handleSummary(data) {
  return { stdout: JSON.stringify(data.metrics) };
}
