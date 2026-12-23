// npm run test:crowd -- <size>: many learners at once on a temporary local Worker (decision 0263).
// Every phone runs the learner app's own progress code. The Worker, its learner stores and D1 run in Cloudflare's
// runtime on loopback. Nothing leaves the machine: email goes to a stand-in for Resend (mailbox.mjs).
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { arch, cpus, platform, release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { emptyDay } from '@fluent/shared/usage';
import { migrate } from '../support/cost-worker.mjs';
import { bundleWorker, startLocalWorker } from '../support/local-worker.mjs';
import { learnerStores } from '../support/learner-store.mjs';
import { d1, migratedDatabase } from '../support/d1-sqlite.mjs';
import { DAY, Failure, expectConverged, random } from '../support/phones.mjs';
import { openSession } from '../../../worker/src/sign-in/sessions.ts';
import { syncProgress } from '../../../worker/src/progress/progress.ts';
import { Client, tally, timings } from './client.mjs';
import { Learner, plan, population } from './learners.mjs';
import { mailbox } from './mailbox.mjs';
import { markdown } from './report.mjs';

const SEED = 20261218;
/** How many days ago each report was that the Worker before 0570 kept in D1: some still correctable, some over a month */
const OLD_USAGE_DAYS = [2, 3, 9, 33, 34, 35];
const USAGE_MONTH = 31;
const secret = () => randomBytes(32).toString('hex');
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** A wait that never keeps the run alive once everything else is done */
const waitAtMost = (ms) => new Promise((done) => setTimeout(done, ms).unref());

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  return port;
}

/** A history saved before the learner stores, built by the same phones against the in-process Worker (0234) */
async function legacyHistory(learners, start) {
  const shared = migratedDatabase(learners.map((l) => l.world.account));
  const env = { SESSION_PEPPER: secret(), OTP_DELIVERY: 'dev-log', DB: d1(shared) };
  env.LEARNERS = learnerStores(env);
  const histories = new Map();
  try {
    for (const learner of learners) {
      const { world } = learner;
      const cookie = (await openSession(env, world.account, start, 'code')).split(';')[0];
      world.post = async (request) => {
        const res = await syncProgress(
          new Request('http://fluent.test/api/v1/progress/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify(request)
          }),
          env,
          world.time
        );
        if (!res.ok) throw new Failure(res.status);
        return res.json();
      };
      for (let d = 0; d < 6; d++) {
        world.time += DAY / 2 + learner.r.int(2 * DAY);
        for (const phone of learner.phones) {
          for (let i = 0; i < 4; i++) await learner.step(phone);
          await phone.settle();
        }
      }
      for (const phone of learner.phones) await phone.settle();
      const rows = env.LEARNERS.sql(world.account)
        .prepare('SELECT seq,id,v,received_at,changes_count,changes FROM progress_batches ORDER BY seq')
        .all();
      for (const row of rows) learner.legacy.add(row.id);
      histories.set(learner, rows);
      world.post = (request, phone) => learner.post(request, phone);
    }
  } finally {
    env.LEARNERS.close();
    shared.close();
  }
  return histories;
}

/** What Admin's totals and each person's count of study days must come to, added up from what the phones sent */
class ExpectedUsage {
  days = new Map();
  studied = new Map();

  add(account, { day, context, counters }) {
    const total = this.days.get(day) ?? { learners: new Set(), counts: {} };
    this.days.set(day, total);
    total.learners.add(account);
    const add = (key, n) => n && (total.counts[key] = (total.counts[key] ?? 0) + n);
    add(context.platform, 1);
    for (const [name, n] of Object.entries(counters)) add(context.platform + ':' + name, n);
    if (counters['session.count']) this.studied.set(account, (this.studied.get(account) ?? new Set()).add(day));
  }
}

/**
 * Reports the Worker before 0570 kept in D1. A person's recent ones move to their store when a phone of theirs next
 * reports; the cleanup removes the ones over a month old. Neither may change a total.
 */
async function oldUsage(DB, learners, today, expected) {
  const statements = [];
  for (const back of OLD_USAGE_DAYS) {
    const day = utcDay(today - back * DAY_MS);
    for (const learner of learners) {
      if ((learner.n + back) % 3 === 0) continue;
      const data = emptyDay(day);
      data.context = { ...data.context, platform: learner.n % 2 ? 'ios' : 'android', viewport: 390 };
      data.counters = { 'launch.count': 1 + (learner.n % 4), 'session.count': 1, 'rate.knew': learner.n % 7 };
      expected.add(learner.world.account, data);
      statements.push(
        DB.prepare(
          'INSERT INTO usage_days(user_id,install_id,day,revision,received_at,data) VALUES (?,?,?,1,?,?)'
        ).bind(
          learner.world.account,
          '00000000-0000-4000-8000-' + String(learner.n).padStart(12, '0'),
          day,
          today - back * DAY_MS,
          JSON.stringify(data)
        )
      );
    }
  }
  for (let i = 0; i < statements.length; i += 200) await DB.batch(statements.slice(i, i + 200));
}

const learnersSize = population(process.argv.slice(2));
const run = secret();
const dir = mkdtempSync(join(tmpdir(), 'fluent-crowd-'));
const r = random(SEED);
const mail = mailbox({ random: random(SEED + 1), failRate: 0.05, lostRate: 0.03 });
const findings = tally();
const stats = {
  checkpoints: 0,
  foldedPages: 0,
  storeRestarts: 0,
  tallyRestarts: 0,
  workerRestarts: 0,
  maintenance: 0,
  ticks: 0
};
const deliberate = [];
const signIns = [];
const started = Date.now();
let local;
let client;
const phase = {};

// The scheduled work runs at its own cadence while the crowd studies: the minute tick for mail and, much more
// often than the real ten minutes, the maintenance that copies, retires and cleans up.
async function scheduled(cron, at = Date.now()) {
  // Cleanup starts at 06:00 UTC (0236). Before that, the run asks as if it were 06:01 today.
  const day = new Date(at);
  const opens = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 6, 1);
  const worker = await local.getWorker();
  await worker.scheduled({ cron, scheduledTime: new Date(Math.max(at, opens)) });
}

async function restartWorker() {
  const outage = { from: Date.now() };
  deliberate.push(outage);
  await local.dispose();
  local = startLocalWorker(options);
  await local.ready;
  outage.to = Date.now();
  stats.workerRestarts++;
}

/** One of the routes only this test has (worker.mjs) */
const crowd = (path, account) =>
  fetch(origin + path + (account ? '?id=' + encodeURIComponent(account) : ''), {
    method: 'POST',
    headers: { 'X-Run': run }
  });

const port = await freePort();
const origin = 'http://127.0.0.1:' + port;
const options = {
  dir,
  script: await bundleWorker(fileURLToPath(new URL('./worker.mjs', import.meta.url))),
  bindings: {
    OTP_DELIVERY: 'email',
    SENDER_EMAIL: 'codes@crowd-check.net',
    RESEND_API_KEY: 're_crowd_local_only',
    MAIL_SLOTS: 7,
    OTP_PEPPER: secret(),
    SESSION_PEPPER: secret(),
    RUN: run
  },
  store: 'CrowdStore',
  tally: 'CrowdTally',
  outbound: mail.outbound,
  port
};

// An interruption ends the run at once. Miniflare stops workerd on exit, and the run's directory goes with it.
process.once('exit', () => rmSync(dir, { force: true, recursive: true }));
for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(name, () => process.exit(130));

try {
  local = startLocalWorker(options);
  await local.ready;
  client = new Client(origin, run, 192);
  const { DB } = await local.getBindings();
  await migrate(DB);
  const now = Date.now();
  await DB.batch(
    [
      ['signUp', 'open'],
      ['signUpDailyCap', '1000000']
    ].map(([k, v]) =>
      DB.prepare('INSERT OR REPLACE INTO app_settings(key,value,updated_at,updated_by) VALUES (?,?,?,?)').bind(
        k,
        v,
        now,
        'crowd'
      )
    )
  );
  const start = now + 60_000;
  const learners = Array.from({ length: learnersSize }, (_, i) => {
    const p = plan(i + 1, r);
    if (p.kind === 'signUp' && p.devices === 2 && p.newPhoneDay < 0) p.newPhoneDay = 2;
    return new Learner(p, { client, tally: findings, start: start + (i + 1) * 7, stats });
  });
  for (const l of learners) if (l.kind !== 'signUp') l.world.account = 'learner' + l.n;

  // Accounts that exist before the run. Legacy learners keep their old cookies and their D1 history.
  console.log('Preparing', learners.length, 'learners');
  const existing = learners.filter((l) => l.kind !== 'signUp');
  for (let i = 0; i < existing.length; i += 50) {
    const group = existing.slice(i, i + 50);
    const res = await fetch(origin + '/crowd/accounts', {
      method: 'POST',
      headers: { 'X-Run': run },
      body: JSON.stringify({
        accounts: group.map((l) => ({
          id: l.world.account,
          email: l.email,
          start: l.world.time,
          phones: l.devices,
          legacy: l.kind === 'legacy'
        }))
      })
    });
    if (!res.ok) throw Error('Could not prepare accounts: ' + res.status);
    const cookies = await res.json();
    for (const l of group) for (const cookie of cookies[l.world.account]) await l.addPhone(cookie);
  }
  const legacy = learners.filter((l) => l.kind === 'legacy');
  console.log('Saving', legacy.length, 'histories the old way');
  const histories = await legacyHistory(legacy, start);
  for (const [l, rows] of histories) {
    const res = await fetch(origin + '/crowd/legacy', {
      method: 'POST',
      headers: { 'X-Run': run },
      body: JSON.stringify({ id: l.world.account, batches: rows })
    });
    if (!res.ok) throw Error('Could not save a legacy history: ' + res.status);
  }
  const usageExpected = new ExpectedUsage();
  await oldUsage(DB, existing, Date.now(), usageExpected);

  /**
   * A phone signs in by email code, as the app does, and keeps the session cookie. When a request gets no answer
   * (the Worker restarted under it), the person asks for a new code a minute later, as the app lets them.
   */
  async function signIn(learner, phone, kind) {
    const entry = { kind, attempts: 0 };
    signIns.push(entry);
    for (let attempt = 1; attempt <= 3; attempt++) {
      entry.attempts = attempt;
      if (attempt > 1) await pause(Math.max(0, (learner.lastCode ?? 0) + 61_000 - Date.now()));
      const done = await tryCode(learner, phone, entry);
      if (done !== 'again') return done;
    }
    return false;
  }

  const unanswered = (res) => res.status === 0 || res.status >= 500;

  async function tryCode(learner, phone, entry) {
    const asked = await client.request('code', '/api/v1/auth/request', {
      phone,
      body: { email: learner.email, language: 'en' }
    });
    learner.lastCode = asked.at;
    Object.assign(entry, {
      status: asked.status,
      queued: asked.body?.waitSeconds > 0,
      waitSeconds: asked.body?.waitSeconds,
      highLoad: asked.body?.highLoad,
      ms: asked.ms,
      at: asked.at - started
    });
    if (unanswered(asked)) return 'again';
    if (asked.status !== 200 || !asked.body?.accepted) return false;
    // The person opens the newest email they have not used yet, which may come from an earlier try
    const message = await Promise.race([mail.nextCode(learner.email, learner.mailSeen ?? 0), waitAtMost(180_000)]);
    if (!message) return ((entry.lost = true), false);
    learner.mailSeen = message.at + 1;
    entry.waitMs = Math.max(0, message.at - asked.at);
    entry.beforeAnswer = message.at <= asked.at + asked.ms;
    const verified = await client.request('code', '/api/v1/auth/verify', {
      phone,
      body: { email: learner.email, code: message.code }
    });
    entry.verified = verified.status;
    entry.refusedAs = verified.body?.error;
    if (unanswered(verified)) return 'again';
    if (verified.status !== 200) return false;
    const again = await client.request('reuse', '/api/v1/auth/verify', {
      phone: { network: phone.network, cookies: new Map() },
      body: { email: learner.email, code: message.code }
    });
    entry.reused = again.status;
    learner.world.account ??= verified.body.user.id;
    findings.check(verified.body.user.id, learner.world.account, `learner ${learner.n}: one account per address`);
    return true;
  }

  async function newPhone(learner) {
    const wait = (learner.lastCode ?? 0) + 61_000 - Date.now();
    if (wait > 0) await pause(wait);
    const phone = await learner.addPhone();
    const kind = learner.phones.length > 1 ? 'new phone' : 'first phone';
    if (await signIn(learner, phone, kind)) learner.added.push(phone);
    else learner.phones.pop();
  }

  // A code on a quiet day goes out before the answer (0262)
  console.log('Quiet sign-ins');
  const quiet = learners.filter((l) => l.kind === 'signUp').slice(0, 5);
  for (const l of quiet) {
    await signIn(l, await l.addPhone(), 'quiet');
    await pause(1500);
  }

  // Background work while the crowd studies: maintenance, the minute tick and store restarts
  let studying = true;
  let endStudy;
  const studyEnds = new Promise((done) => (endStudy = done));
  const whileStudying = async (ms, work) => {
    while (studying) {
      await Promise.race([waitAtMost(ms), studyEnds]);
      if (studying) await work();
    }
  };
  const chaos = [
    whileStudying(5000, async () => {
      await scheduled('*/10 * * * *').catch(() => undefined);
      stats.maintenance++;
    }),
    whileStudying(60_000, async () => {
      await scheduled('* * * * *').catch(() => undefined);
      stats.ticks++;
    }),
    whileStudying(4000, async () => {
      await crowd('/crowd/restart-tally').catch(() => undefined);
      stats.tallyRestarts++;
    }),
    whileStudying(1500, async () => {
      const busy = learners.filter((l) => l.world.account && l.phones.length);
      for (let i = 0; i < 2 && busy.length; i++) {
        const l = r.pick(busy);
        deliberate.push({ account: l.world.account, from: Date.now(), to: Date.now() + 5000 });
        await crowd('/crowd/restart', l.world.account).catch(() => undefined);
        stats.storeRestarts++;
      }
    })
  ];

  // The crowd studies. New people sign up all at once two seconds in, while everyone else keeps saving.
  console.log('Studying');
  phase.study = { from: Date.now() };
  let daysDone = 0;
  const totalDays = learners.reduce((n, l) => n + l.days, 0);
  let restarted = false;
  let herdReady;
  const herd = new Promise((resolve) => (herdReady = resolve));
  let waiting = learners.length;
  const live = learners.map(async (l) => {
    if (l.kind === 'signUp' && !quiet.includes(l)) {
      await pause(2000);
      if (!phase.burst) phase.burst = { from: Date.now() };
      await signIn(l, await l.addPhone(), 'sign-up burst');
      phase.burst.to = Math.max(phase.burst.to ?? 0, Date.now());
    }
    if (!l.world.account || (l.dormant && l.kind === 'legacy')) {
      if (--waiting === 0) herdReady();
      return;
    }
    await l.live({
      offlineFrom: (x) => x.days - 2,
      newPhone,
      onDay: () => {
        daysDone++;
        if (!restarted && daysDone > totalDays / 2) {
          restarted = true;
          restartWorker().catch((e) => console.error('Restart failed', e));
        }
      }
    });
    if (--waiting === 0) herdReady();
    await herd;
  });
  await herd;
  phase.study.to = Date.now();

  // Everyone was offline for two days. They all come back at the same moment.
  console.log('Everyone back online at once');
  phase.herd = { from: Date.now() };
  await Promise.all(
    learners.flatMap((l) => (l.world.account && !l.dormant ? l.phones.map((p) => l.settle(p, 80)) : []))
  );
  phase.herd.to = Date.now();
  await Promise.all(live);
  studying = false;
  endStudy();
  await Promise.all(chaos);
  // A usage upload that got no answer is sent again, as the app does at its next launch
  const unsent = learners.flatMap((l) => l.phones.filter((p) => p.unsent.size).map((p) => [l, p]));
  const resent = await Promise.all(unsent.map(([l, p]) => l.sendUsage(p)));

  // Everything settles, then every learner is checked against what its phones did
  console.log('Checking every learner');
  phase.check = { from: Date.now() };
  const { DB: db } = await local.getBindings();
  await scheduled('* * * * *');
  for (let i = 0; i < 40; i++) {
    const open = await db
      .prepare(
        `SELECT (SELECT count(*) FROM cleanup_runs WHERE finished_at IS NULL) AS cleanup,
      (SELECT count(*) FROM progress_batches b LEFT JOIN progress_moves m ON m.user_id=b.user_id
       WHERE b.seq=1 AND m.verified_at IS NULL) AS copies`
      )
      .first();
    if (!open.cleanup && !open.copies) break;
    await scheduled('*/10 * * * *');
  }
  const store = {
    accounts: 0,
    gaps: 0,
    foreign: 0,
    lostConfirmed: 0,
    withCheckpoint: 0,
    legacyCopied: 0,
    sessionsLive: 0
  };
  const inspect = async (l) => (await crowd('/crowd/inspect', l.world.account)).json();
  const checked = learners.filter((l) => l.world.account);
  for (let i = 0; i < checked.length; i += 25) {
    await Promise.all(
      checked.slice(i, i + 25).map(async (l) => {
        const restored = l.added.filter((p) => p !== l.phones[0]);
        const before = await inspect(l);
        const folded = !!before.checkpoint;
        const { newPhone } = await expectConverged(l.world, l.dormant ? [] : l.phones, {
          folded,
          restored,
          open: () => l.checkPhone(origin, run)
        });
        await newPhone.discard();
        const s = await inspect(l);
        store.accounts++;
        if (s.checkpoint) store.withCheckpoint++;
        if (l.kind === 'legacy' && s.imported) store.legacyCopied++;
        store.sessionsLive += s.sessions;
        const base = s.checkpoint?.seq ?? 0;
        s.batches.forEach((b, i) => {
          if (b.seq !== base + i + 1) store.gaps++;
          if (!l.sent.has(b.id) && !l.legacy.has(b.id)) store.foreign++;
        });
        const seqs = new Map(s.batches.map((b) => [b.id, b.seq]));
        for (const [id, seq] of l.stored) if (seq > base && seqs.get(id) !== seq) store.lostConfirmed++;
        findings.check(s.imported, 1, `learner ${l.n}: store marked ready`);
        for (const p of [...l.phones]) await p.discard();
      })
    );
  }

  // Usage statistics: every store holds what its phones last had accepted and the recent reports D1 held, and Admin's
  // totals count each of them once, whatever restarted while they were on their way (0570)
  const usage = {
    uploads: 0,
    resent: unsent.length,
    mismatches: resent.filter((ok) => !ok).length,
    days: 0,
    moved: 0,
    totalMismatches: 0,
    rawLeft: 0
  };
  const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  for (const l of checked) {
    await crowd('/crowd/wake', l.world.account);
    const held = new Map((await inspect(l)).usage.map((row) => [row.install_id + row.day, row]));
    // What a store keeps is a month by its learner's clock. What it counted stays counted.
    const month = utcDay(l.world.time - USAGE_MONTH * DAY_MS);
    for (const [key, { day, revision, data }] of l.usage) {
      usage.uploads++;
      const row = held.get(key);
      if (row ? row.revision !== revision || !same(JSON.parse(row.data).counters, data.counters) : day >= month)
        usage.mismatches++;
      held.delete(key);
      usageExpected.add(l.world.account, data);
    }
    usage.moved += held.size;
  }
  await crowd('/crowd/settle');
  usage.days = usageExpected.days.size;
  for (const [day, { learners: people, counts }] of usageExpected.days) {
    const group = await db.prepare("SELECT counts FROM admin_counts WHERE kind='day' AND day=?").bind(day).first();
    if (!group || !same(JSON.parse(group.counts), { ...counts, learners: people.size })) usage.totalMismatches++;
  }
  const { results: members } = await db.prepare('SELECT user_id,days FROM usage_members').all();
  for (const { user_id, days } of members)
    if (days !== (usageExpected.studied.get(user_id)?.size ?? 0)) usage.totalMismatches++;
  usage.rawLeft = (
    await db
      .prepare('SELECT count(*) AS n FROM usage_days WHERE day<?')
      .bind(utcDay(started - USAGE_MONTH * DAY_MS))
      .first()
  ).n;

  // Thirty days after each verified copy, the old D1 rows go. The learner store still restores every legacy phone.
  const retire = { before: 0, after: 0 };
  retire.before = (await db.prepare('SELECT count(*) AS n FROM progress_batches').first()).n;
  const later = Math.max(...learners.map((l) => l.world.time)) + 31 * DAY_MS;
  for (let i = 0; i < 40 && (await db.prepare('SELECT count(*) AS n FROM progress_batches').first()).n; i++)
    await scheduled('*/10 * * * *', later);
  retire.after = (await db.prepare('SELECT count(*) AS n FROM progress_batches').first()).n;
  for (const l of legacy) {
    const { newPhone } = await expectConverged(l.world, [], {
      folded: !!(await inspect(l)).checkpoint,
      open: () => l.checkPhone(origin, run)
    });
    await newPhone.discard();
  }
  phase.check.to = Date.now();

  const failures = { deliberate: 0, unexpected: [] };
  const routes = new Set(['sync', 'usage', 'code']);
  for (const [route, status, at, ms, account] of client.log) {
    if (!routes.has(route) || (status >= 200 && status < 300)) continue;
    const planned = deliberate.some(
      (d) => (!d.account || d.account === account) && at + ms >= d.from - 100 && at <= (d.to ?? Infinity) + 3000
    );
    if (planned && (status === 0 || status >= 500)) failures.deliberate++;
    else failures.unexpected.push({ route, status });
  }
  const result = {
    at: new Date(started).toISOString(),
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    machine: {
      cpu: cpus()[0].model,
      cores: cpus().length,
      os: [platform(), release(), arch()].join(' '),
      node: process.version
    },
    size: process.argv[2],
    seed: SEED,
    minutes: Math.round((Date.now() - started) / 6000) / 10,
    learners: {
      total: learners.length,
      existing: learners.filter((l) => l.kind === 'existing').length,
      signUp: learners.filter((l) => l.kind === 'signUp').length,
      legacy: legacy.length,
      dormant: learners.filter((l) => l.dormant).length,
      phones: learners.reduce((n, l) => n + l.phones.length, 0),
      restoredMidway: learners.reduce((n, l) => n + l.added.filter((p) => p !== l.phones[0]).length, 0)
    },
    requests: {
      total: client.log.length,
      routes: client.routes(),
      duringBurst: phase.burst ? client.routes(phase.burst.from, phase.burst.to) : null,
      herd: client.routes(phase.herd.from, phase.herd.to)
    },
    phases: Object.fromEntries(Object.entries(phase).map(([k, v]) => [k, Math.round((v.to - v.from) / 100) / 10])),
    failures: {
      deliberate: failures.deliberate,
      unexpected: failures.unexpected.length,
      kinds: count(failures.unexpected)
    },
    correctness: { checks: findings.checks, mismatches: findings.found.length, examples: findings.found.slice(0, 20) },
    reused: client.routes().reuse?.statuses ?? {},
    store,
    usage,
    retire,
    chaos: stats,
    mail: {
      ...mail.summary(),
      signIns: summarizeSignIns(signIns),
      // What went wrong for each sign-in that did not end signed in, with no address or code
      failedSignIns: signIns
        .filter((s) => s.verified !== 200)
        .map(({ kind, attempts, status, queued, waitSeconds, beforeAnswer, lost, verified, refusedAs }) => ({
          kind,
          attempts,
          status,
          queued,
          waitSeconds,
          beforeAnswer,
          lost,
          verified,
          refusedAs
        }))
    }
  };
  const signedUp = Object.values(result.mail.signIns);
  result.passed =
    result.correctness.mismatches === 0 &&
    result.failures.unexpected === 0 &&
    store.gaps === 0 &&
    store.foreign === 0 &&
    store.lostConfirmed === 0 &&
    store.legacyCopied === legacy.length &&
    usage.mismatches === 0 &&
    usage.totalMismatches === 0 &&
    usage.rawLeft === 0 &&
    retire.after === 0 &&
    result.mail.busiestSecond <= 7 &&
    result.mail.refusedByResendPace === 0 &&
    result.mail.duplicateEmails === 0 &&
    result.mail.otherHosts === 0 &&
    signedUp.every((s) => s.signedIn === s.count && s.codeUsedTwice === 0) &&
    result.mail.signIns.quiet?.sentBeforeAnswer === result.mail.signIns.quiet?.count;
  const out = 'docs/quality/load-tests';
  mkdirSync(out, { recursive: true });
  const name = 'crowd-' + result.size;
  const previous = readdirSync(out)
    .filter((f) => f.startsWith(name + '-') && f.endsWith('.json'))
    .sort()
    .at(-1);
  const raw = name + '-' + result.at.replaceAll(':', '-') + '.json';
  writeFileSync(join(out, raw), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  const report = markdown(result, previous ? JSON.parse(readFileSync(join(out, previous), 'utf8')) : null, raw);
  writeFileSync(join(out, name + '.md'), report);
  console.log(report);
  if (!result.passed) process.exitCode = 1;
} finally {
  try {
    await local?.dispose();
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
}

function count(list) {
  const by = {};
  for (const f of list) by[f.route + ' ' + f.status] = (by[f.route + ' ' + f.status] ?? 0) + 1;
  return by;
}

function summarizeSignIns(list) {
  const by = {};
  for (const kind of new Set(list.map((s) => s.kind))) {
    const of = list.filter((s) => s.kind === kind);
    by[kind] = {
      count: of.length,
      refused: of.filter((s) => s.status !== 200).length,
      queued: of.filter((s) => s.queued).length,
      sentBeforeAnswer: of.filter((s) => s.beforeAnswer).length,
      neverArrived: of.filter((s) => s.lost).length,
      signedIn: of.filter((s) => s.verified === 200).length,
      codeUsedTwice: of.filter((s) => s.reused === 200).length,
      answerMs: timings(of.map((s) => s.ms)),
      emailMs: timings(of.filter((s) => s.waitMs !== undefined).map((s) => s.waitMs))
    };
  }
  return by;
}
