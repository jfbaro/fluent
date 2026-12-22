// Publish to production (decisions 0081 and 0261): staging keeps the records the deploy tools write, shows whether
// production can take its release, and asks GitHub to publish only when every check holds for the commit the admin
// confirmed. The owner approves the run on GitHub.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isUnderWay, type PromotionView } from '@fluent/shared/api';
import type { Env, User } from '../env.ts';
import { rehearsalJob } from '@fluent/shared/release-checks';
import {
  GREEN,
  ON_MAIN,
  VERIFIED,
  handleRecord,
  promotionChecks,
  promotionView,
  runState,
  startPromotion
} from './promotion.ts';

const TOKEN = 't'.repeat(40);
const COMMIT = 'c'.repeat(40);
const MANIFEST = 'releases/manifest.0123456789abcdef0123456789abcdef.json';
const PASS = { commit: COMMIT, releaseId: '9072f32ccaf70758', manifestKey: MANIFEST, productionGaps: [] as string[] };
const ADMIN = { id: 'u1', email: 'owner@example.com', role: 'admin', status: 'active' } as User;

/** A database with the audit trail and one live publication */
function site(live = { release_id: PASS.releaseId, manifest_key: MANIFEST }) {
  const events: { id: number; at: number; actor: string; action: string; detail: string }[] = [];
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    run: async () => {
      const [at, actor, action, detail] = args as [number, string, string, string];
      events.push({ id: events.length + 1, at, actor, action, detail });
      return {};
    },
    first: async () => {
      if (sql.includes('FROM publications'))
        return { generation: 7, published_at: 1, html_key: 'html/learner.a.html', note: null, ...live };
      return events.filter((event) => event.action === args[0]).at(-1) ?? null;
    }
  });
  const env = {
    DB: { prepare: (sql: string) => statement(sql) },
    PUBLISH_TOKEN: TOKEN,
    SESSION_PEPPER: 'p'.repeat(40),
    GITHUB_PROMOTE_TOKEN: 'github_pat_test'
  } as unknown as Env;
  return { env, events };
}

const publisher = (path: string, init: { method?: string; body?: unknown; token?: string } = {}) =>
  new Request(`https://staging.example/api/v1/publish/records/${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${init.token ?? TOKEN}` },
    body: init.body === undefined ? undefined : JSON.stringify(init.body)
  });
const keep = (env: Env, kind: string, value: unknown) =>
  handleRecord(publisher(kind, { method: 'POST', body: { value } }), env, kind);
const read = async (env: Env, kind: string) =>
  ((await (await handleRecord(publisher(kind), env, kind)).json()) as { record: Record<string, unknown> | null })
    .record;

describe("staging's records for Publish to production", () => {
  it('keeps the pass of the outside check and gives back the latest, until a change clears it', async () => {
    const { env } = site();
    expect(await read(env, 'staging-pass')).toBeNull();
    expect((await keep(env, 'staging-pass', PASS)).status).toBe(201);
    expect(await read(env, 'staging-pass')).toMatchObject(PASS);
    await keep(env, 'staging-pass', null);
    expect(await read(env, 'staging-pass')).toBeNull();
  });

  it('takes only the publish token, known kinds and well-formed values', async () => {
    const { env, events } = site();
    await expect(
      handleRecord(publisher('staging-pass', { token: 'x'.repeat(40) }), env, 'staging-pass')
    ).rejects.toMatchObject({ status: 401 });
    await expect(handleRecord(publisher('anything'), env, 'anything')).rejects.toMatchObject({ status: 404 });
    for (const value of [
      { ...PASS, commit: 'abc' },
      { ...PASS, manifestKey: '../secret' },
      { ...PASS, productionGaps: Array.from({ length: 51 }, () => 'gap') },
      { ...PASS, productionGaps: undefined }
    ])
      await expect(keep(env, 'staging-pass', value)).rejects.toMatchObject({ status: 400, code: 'INVALID_RECORD' });
    await expect(keep(env, 'site-files', { digest: 'short' })).rejects.toMatchObject({ status: 400 });
    await expect(keep(env, 'production-release', { ...PASS, generation: 0 })).rejects.toMatchObject({ status: 400 });
    expect(events).toEqual([]);
  });

  it('keeps only the fields it knows', async () => {
    const { env } = site();
    await keep(env, 'production-release', { ...PASS, generation: 9, extra: 'dropped' });
    expect(await read(env, 'production-release')).not.toHaveProperty('extra');
  });
});

describe('the checks before production', () => {
  const ready = {
    live: { generation: 7, releaseId: PASS.releaseId, manifestKey: MANIFEST },
    pass: PASS,
    production: null,
    commit: { onMain: true, problems: [] },
    review: { verified: true }
  };
  const failing = (facts: Parameters<typeof promotionChecks>[0]) =>
    promotionChecks(facts)
      .filter((check) => !check.ok)
      .map((check) => `${check.label}: ${check.detail}`);

  it('all hold for a release that passed on staging from a green commit on main that production lacks', () => {
    expect(failing(ready)).toEqual([]);
  });

  it('wait for staging to pass its check again after it changed or put another release live', () => {
    expect(failing({ ...ready, pass: null })[0]).toBe(
      'Staging passed its outside check: Staging has not passed a check since it last changed. Deploy to staging again.'
    );
    expect(
      failing({ ...ready, live: { generation: 8, releaseId: 'aaaaaaaaaaaa', manifestKey: 'releases/manifest.2.json' } })
    ).toEqual([
      'Staging passed its outside check: Staging serves release aaaaaaaaaaaa, but release 9072f32ccaf70758 passed. Deploy to staging again.'
    ]);
  });

  it('say what production would refuse, a commit off main and the checks GitHub lacks', () => {
    expect(failing({ ...ready, pass: { ...PASS, productionGaps: ['secret X: only staging has it'] } })).toEqual([
      'Staging runs like production: Production would refuse: secret X: only staging has it.'
    ]);
    expect(failing({ ...ready, commit: { onMain: false, problems: [] } })).toEqual([
      `${ON_MAIN}: ccccccc is not on main. Production takes only commits from main.`
    ]);
    const problems = ['a: failure', 'b: failure', 'c has not finished', 'd: cancelled', 'e: failure'];
    expect(failing({ ...ready, commit: { onMain: true, problems } })).toEqual([
      `${GREEN}: a: failure; b: failure; c has not finished; and 2 more.`
    ]);
    expect(failing({ ...ready, commit: { error: 'GitHub did not answer.' } })).toEqual([
      `${ON_MAIN}: GitHub did not answer.`,
      `${GREEN}: GitHub did not answer.`
    ]);
  });

  it('ask for the security check of the generation staging serves (0513)', () => {
    expect(failing({ ...ready, review: { verified: false } })).toEqual([
      `${VERIFIED}: Generation 7 has not passed its security check since the last deploy to staging. Run npm run verify:staging on the Mac.`
    ]);
    expect(failing({ ...ready, review: { error: 'GitHub did not answer.' } })).toEqual([
      `${VERIFIED}: GitHub did not answer.`
    ]);
    expect(failing({ ...ready, review: null })).toEqual([`${VERIFIED}: Known once staging passes its check.`]);
  });

  it('say when production already serves the release', () => {
    expect(failing({ ...ready, production: { ...PASS, generation: 9 } })).toEqual([
      'Production does not serve this release yet: Production already serves it.'
    ]);
  });
});

describe('a run of the publish on GitHub', () => {
  const run = (status: string, conclusion: string | null) =>
    runState({
      status,
      conclusion,
      html_url: 'https://github.com/jfbaro/fluent/actions/runs/1',
      created_at: '2026-12-14T01:02:00Z',
      display_title: `Publish ${COMMIT} to production`
    });

  it('reads as waiting, running, published or failed, with the commit its name carries', () => {
    expect(run('queued', null)).toMatchObject({ state: 'waiting', commit: COMMIT });
    expect(run('requested', null).state).toBe('waiting');
    expect(run('in_progress', null).state).toBe('running');
    expect(run('completed', 'success').state).toBe('published');
    expect(run('completed', 'failure').state).toBe('failed');
    expect(run('completed', 'cancelled').state).toBe('failed');
    expect(run('completed', 'success').startedAt).toBe(Date.UTC(2026, 11, 14, 1, 2));
  });

  it('waits for approval while GitHub holds the run for the owner to approve it (0261)', () => {
    expect(run('waiting', null)).toMatchObject({ state: 'approval', commit: COMMIT });
    expect(isUnderWay(run('waiting', null))).toBe(true);
    expect(run('completed', 'failure').state).toBe('failed');
  });
});

describe('the Publish to production button', () => {
  let github: { url: string; method: string; body: unknown }[];
  let checkRuns: { id: number; name: string; status: string; conclusion: string }[];
  let verifiedGeneration: number;
  let verifiedAt: number;

  beforeEach(() => {
    github = [];
    verifiedGeneration = 7;
    verifiedAt = Date.now() + 60_000;
    checkRuns = (['chrome', 'safari'] as const).flatMap((browser, i) => [
      ...[1, 2, 3, 4].map((part) => ({
        id: i * 4 + part,
        name: `Every journey / ${browser}, part ${part}`,
        status: 'completed',
        conclusion: 'success'
      })),
      { id: i + 3, name: rehearsalJob(browser, 8), status: 'completed', conclusion: 'success' }
    ]);
    checkRuns.push({ id: 100, name: 'Full release summary', status: 'completed', conclusion: 'success' });
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      github.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : null });
      if (url.includes('/compare/')) return Response.json({ ahead_by: 0 });
      if (url.includes('/check-runs')) return Response.json({ total_count: checkRuns.length, check_runs: checkRuns });
      if (url.includes('/verify-staging.yml/runs?'))
        return Response.json({
          workflow_runs: [
            {
              id: 5,
              display_title: `Verify staging generation ${verifiedGeneration}`,
              head_branch: 'main',
              event: 'workflow_dispatch',
              run_attempt: 1,
              status: 'completed',
              conclusion: 'success',
              created_at: new Date(verifiedAt).toISOString()
            }
          ]
        });
      if (url.includes('/runs?')) return Response.json({ workflow_runs: [] });
      if (url.endsWith('/dispatches')) return new Response(null, { status: 204 });
      return new Response('{}', { status: 404 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const press = (env: Env, commit: string) =>
    startPromotion(
      new Request('https://staging.example/api/v1/admin/promotion', {
        method: 'POST',
        body: JSON.stringify({ commit })
      }),
      env,
      ADMIN
    );

  it('is not offered where the Worker has no GitHub token, as on production', async () => {
    const { env } = site();
    expect(await promotionView({ ...env, GITHUB_PROMOTE_TOKEN: undefined })).toEqual({ available: false });
  });

  it('asks for the publish on main for the commit and release the admin confirmed, and says it is waiting for GitHub', async () => {
    const { env, events } = site();
    await keep(env, 'staging-pass', PASS);
    const view = (await promotionView(env)) as Extract<PromotionView, { available: true }>;
    expect(view.ready).toBe(true);
    const res = await press(env, COMMIT);
    expect(res.status).toBe(202);
    const after = (await res.json()) as Extract<PromotionView, { available: true }>;
    expect(after).toMatchObject({ ready: false, run: { state: 'waiting', commit: COMMIT } });
    const dispatch = github.find((call) => call.method === 'POST');
    expect(dispatch).toEqual({
      url: 'https://api.github.com/repos/jfbaro/fluent/actions/workflows/promote.yml/dispatches',
      method: 'POST',
      body: { ref: 'main', inputs: { commit: COMMIT, release: PASS.releaseId } }
    });
    expect(events.at(-1)).toMatchObject({ actor: ADMIN.email, action: 'production.request' });
    // The request stays on screen until GitHub lists its run, so a second press waits
    await expect(press(env, COMMIT)).rejects.toMatchObject({ status: 409, code: 'PUBLISH_RUNNING' });
  });

  it('starts nothing when staging changed since the page loaded, or a check does not hold', async () => {
    const { env } = site();
    await keep(env, 'staging-pass', PASS);
    await expect(press(env, 'd'.repeat(40))).rejects.toMatchObject({ status: 409, code: 'STAGING_CHANGED' });
    checkRuns.find((r) => r.name === 'Every journey / safari, part 1')!.conclusion = 'failure';
    await expect(press(env, COMMIT)).rejects.toMatchObject({
      status: 409,
      code: 'NOT_READY',
      message: 'Every journey / safari, part 1: failure.'
    });
    checkRuns.find((r) => r.name === 'Every journey / safari, part 1')!.conclusion = 'success';
    // Staging has since served another generation than the one its security check saw
    verifiedGeneration = 6;
    await expect(press(env, COMMIT)).rejects.toMatchObject({
      status: 409,
      code: 'NOT_READY',
      message:
        'Generation 7 has not passed its security check since the last deploy to staging. Run npm run verify:staging on the Mac.'
    });
    // A deploy that changed only the Worker kept the generation: the check from before it says nothing about it
    verifiedGeneration = 7;
    verifiedAt = Date.now() - 60_000;
    await expect(press(env, COMMIT)).rejects.toMatchObject({
      status: 409,
      code: 'NOT_READY',
      message:
        'Generation 7 has not passed its security check since the last deploy to staging. Run npm run verify:staging on the Mac.'
    });
    expect(github.some((call) => call.method === 'POST')).toBe(false);
  });
});
