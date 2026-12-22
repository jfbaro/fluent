/**
 * Publish to production (decision 0081). Staging's admin shows whether production can take the release staging
 * serves, and starts .github/workflows/promote.yml, which runs the Mac's production deploy on GitHub: the same gate
 * (tools/release/release-gate.mjs), then a byte-for-byte copy of staging's release.
 *
 * Staging keeps three records for it, written with the publish token by the deploy tools (tools/release/publisher.mjs)
 * and kept in the audit trail: the release that passed staging's outside check (staging-pass), the release production
 * last got (production-release) and the digest of the Mac's site files (site-files).
 */
import { isUnderWay, type PromotionCheck, type PromotionRun, type PromotionView } from '@fluent/shared/api';
import {
  COMMIT,
  PROMOTE_WORKFLOW,
  VERIFY_STAGING_WORKFLOW,
  checkProblems,
  stagingVerified,
  type CheckRun,
  type StagingRun
} from '@fluent/shared/release-checks';
import { REPOSITORY } from '@fluent/shared/repository';
import { recordEvent } from '../operations/audit.ts';
import type { Env, User } from '../env.ts';
import { github } from './github.ts';
import { HttpError, json, readJson } from '../http.ts';
import { OBJECT_KEY, currentPublication, requirePublisher } from './publication.ts';

interface StagingPass {
  commit: string;
  releaseId: string;
  manifestKey: string;
  /** Differences from production that the staging deploy found, which a production deploy refuses (decision 0077) */
  productionGaps: string[];
}

interface ProductionRelease {
  commit: string;
  releaseId: string;
  manifestKey: string;
  generation: number;
}

/** A record as it was kept, with when */
type Kept<T> = T & { at: number };

const RELEASE_ID = /^[0-9a-f]{12,64}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const isText = (value: unknown, pattern: RegExp): value is string => typeof value === 'string' && pattern.test(value);
const invalid = () => new HttpError(400, 'INVALID_RECORD');

/** Each record's shape. A record is only replaced by a newer one; null clears staging's pass when staging changes. */
const RECORDS = {
  'staging-pass': (value: unknown): StagingPass | null => {
    if (value === null) return null;
    const v = (value ?? {}) as Partial<StagingPass>;
    const gaps = v.productionGaps;
    if (
      !isText(v.commit, COMMIT) ||
      !isText(v.releaseId, RELEASE_ID) ||
      !isText(v.manifestKey, OBJECT_KEY) ||
      !Array.isArray(gaps) ||
      gaps.length > 50 ||
      !gaps.every((gap) => typeof gap === 'string' && gap.length <= 400)
    )
      throw invalid();
    return { commit: v.commit, releaseId: v.releaseId, manifestKey: v.manifestKey, productionGaps: gaps };
  },
  'production-release': (value: unknown): ProductionRelease => {
    const v = (value ?? {}) as Partial<ProductionRelease>;
    if (
      !isText(v.commit, COMMIT) ||
      !isText(v.releaseId, RELEASE_ID) ||
      !isText(v.manifestKey, OBJECT_KEY) ||
      !Number.isInteger(v.generation) ||
      (v.generation as number) < 1
    )
      throw invalid();
    return { commit: v.commit, releaseId: v.releaseId, manifestKey: v.manifestKey, generation: v.generation as number };
  },
  'site-files': (value: unknown): { digest: string } => {
    const digest = (value as { digest?: unknown } | null)?.digest;
    if (!isText(digest, DIGEST)) throw invalid();
    return { digest };
  }
};
type RecordKind = keyof typeof RECORDS;
const isKind = (kind: string): kind is RecordKind => Object.hasOwn(RECORDS, kind);

/** A record of a known kind, checked against its shape; each kind is named here, never looked up from the request */
function validRecord(kind: RecordKind, value: unknown) {
  switch (kind) {
    case 'staging-pass':
      return RECORDS['staging-pass'](value);
    case 'production-release':
      return RECORDS['production-release'](value);
    case 'site-files':
      return RECORDS['site-files'](value);
  }
}

/** The latest event of one action, its detail parsed; null when there is none or it was cleared */
async function latest<T>(env: Env, action: string): Promise<Kept<T> | null> {
  const row = await env.DB.prepare(`SELECT at, detail FROM audit_events WHERE action = ? ORDER BY id DESC LIMIT 1`)
    .bind(action)
    .first<{ at: number; detail: string | null }>();
  const detail = row?.detail ? (JSON.parse(row.detail) as T | null) : null;
  return row && detail ? { ...detail, at: row.at } : null;
}

const latestRecord = <K extends RecordKind>(env: Env, kind: K) =>
  latest<NonNullable<ReturnType<(typeof RECORDS)[K]>>>(env, `record.${kind}`);

/** GET and POST /api/v1/publish/records/<kind>: read the latest record of a kind, or keep a new one { value } */
export async function handleRecord(request: Request, env: Env, kind: string): Promise<Response> {
  await requirePublisher(request, env);
  if (!isKind(kind)) throw new HttpError(404, 'NOT_FOUND');
  if (request.method === 'GET') return json({ record: await latestRecord(env, kind) });
  const body = await readJson<{ value?: unknown }>(request, 32_768);
  await recordEvent(env, 'publisher', `record.${kind}`, validRecord(kind, body.value));
  return json({ kept: kind }, 201);
}

/** What GitHub says about the commit that passed: whether main contains it, and what its checks lack */
type CommitFacts = { onMain: boolean; problems: string[] } | { error: string };

/** Whether Verify staging passed on what staging serves, since its last deploy (0513) */
type ReviewFacts = { verified: boolean } | { error: string };

/** The facts behind the checks */
interface Facts {
  /** The release staging serves now */
  live: { generation: number; releaseId: string; manifestKey: string } | null;
  pass: StagingPass | null;
  production: ProductionRelease | null;
  commit: CommitFacts | null;
  review: ReviewFacts | null;
}

export const ON_MAIN = 'The commit is on main';
export const VERIFIED = 'Staging passed its security check';
export const GREEN = 'Every check on GitHub is green, with every journey and the update rehearsal in Chrome and Safari';

/** The conditions production's deploy also enforces, in the order a release meets them (decision 0081) */
export function promotionChecks({ live, pass, production, commit, review }: Facts): PromotionCheck[] {
  const later = 'Known once staging passes its check.';
  const passed = !!pass && live?.manifestKey === pass.manifestKey;
  const checks: PromotionCheck[] = [
    {
      label: 'Staging passed its outside check',
      ok: passed,
      detail: passed
        ? null
        : pass
          ? `Staging serves release ${live?.releaseId ?? 'none'}, but release ${pass.releaseId} passed. Deploy to staging again.`
          : 'Staging has not passed a check since it last changed. Deploy to staging again.'
    },
    {
      label: VERIFIED,
      ok: !!review && 'verified' in review && review.verified,
      detail: !review
        ? later
        : 'error' in review
          ? review.error
          : review.verified
            ? null
            : `Generation ${live?.generation} has not passed its security check since the last deploy to staging. Run npm run verify:staging on the Mac.`
    },
    {
      label: 'Staging runs like production',
      ok: !!pass && pass.productionGaps.length === 0,
      detail: !pass
        ? later
        : pass.productionGaps.length
          ? `Production would refuse: ${pass.productionGaps.join('; ')}.`
          : null
    }
  ];
  if (!pass || !commit)
    checks.push({ label: ON_MAIN, ok: false, detail: later }, { label: GREEN, ok: false, detail: later });
  else if ('error' in commit)
    checks.push({ label: ON_MAIN, ok: false, detail: commit.error }, { label: GREEN, ok: false, detail: commit.error });
  else {
    checks.push(
      {
        label: ON_MAIN,
        ok: commit.onMain,
        detail: commit.onMain
          ? null
          : `${pass.commit.slice(0, 7)} is not on main. Production takes only commits from main.`
      },
      {
        label: GREEN,
        ok: commit.problems.length === 0,
        detail: commit.problems.length ? listed(commit.problems) : null
      }
    );
  }
  const already = !!pass && production?.manifestKey === pass.manifestKey;
  checks.push({
    label: 'Production does not serve this release yet',
    ok: !already,
    detail: already ? 'Production already serves it.' : null
  });
  return checks;
}

/** The first problems, then how many more */
function listed(problems: string[]): string {
  const shown = problems.slice(0, 3).join('; ');
  return problems.length > 3 ? `${shown}; and ${problems.length - 3} more.` : `${shown}.`;
}

async function commitFacts(env: Env, commit: string): Promise<CommitFacts> {
  try {
    // From main to the commit: nothing ahead means main contains it. Asked this way round, GitHub lists no commits.
    const compare = await github<{ ahead_by: number }>(env, `/compare/main...${commit}?per_page=1`);
    const runs: CheckRun[] = [];
    for (let page = 1; page <= 3; page++) {
      const body = await github<{ total_count: number; check_runs: CheckRun[] }>(
        env,
        `/commits/${commit}/check-runs?per_page=100&page=${page}`
      );
      if (!body) break;
      runs.push(...body.check_runs);
      if (!body.check_runs.length || runs.length >= body.total_count) break;
    }
    return { onMain: compare?.ahead_by === 0, problems: checkProblems(runs) };
  } catch (error) {
    return { error: unanswered(error) };
  }
}

const unanswered = (error: unknown) =>
  error instanceof HttpError ? error.message : 'GitHub did not answer. Try again in a minute.';

async function reviewFacts(env: Env, generation: number, passedAt: number): Promise<ReviewFacts> {
  try {
    const body = await github<{ workflow_runs: StagingRun[] }>(
      env,
      `/actions/workflows/${VERIFY_STAGING_WORKFLOW}/runs?branch=main&event=workflow_dispatch&status=success&per_page=50`
    );
    return { verified: !!stagingVerified(body?.workflow_runs ?? [], generation, passedAt) };
  } catch (error) {
    return { error: unanswered(error) };
  }
}

interface WorkflowRun {
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  display_title: string;
}

/** A request GitHub has not listed a run for stays on screen this long, then the latest run shows again */
const REQUEST_SHOWN_MS = 120_000;
/** How far GitHub's clock and Cloudflare's may differ */
const CLOCK_SLACK_MS = 30_000;
const WORKFLOW_PAGE = `https://github.com/${REPOSITORY}/actions/workflows/${PROMOTE_WORKFLOW}`;

/**
 * A run as the panel shows it; promote.yml names each run after the commit it publishes. GitHub calls a run `waiting`
 * while its environment waits for a reviewer (decision 0261); `queued`, `requested` and `pending` are GitHub starting it.
 */
export function runState(run: WorkflowRun): PromotionRun {
  return {
    state:
      run.status === 'completed'
        ? run.conclusion === 'success'
          ? 'published'
          : 'failed'
        : run.status === 'in_progress'
          ? 'running'
          : run.status === 'waiting'
            ? 'approval'
            : 'waiting',
    commit: /\b[0-9a-f]{40}\b/.exec(run.display_title)?.[0] ?? null,
    startedAt: Date.parse(run.created_at),
    url: run.html_url
  };
}

/** The latest publish to production, or the request for one when GitHub has not listed its run yet */
async function latestRun(env: Env, request: Kept<{ commit: string }> | null): Promise<PromotionRun | null> {
  let run: PromotionRun | null = null;
  try {
    const body = await github<{ workflow_runs: WorkflowRun[] }>(
      env,
      `/actions/workflows/${PROMOTE_WORKFLOW}/runs?per_page=1`
    );
    const last = body?.workflow_runs[0];
    if (last) run = runState(last);
  } catch {
    // The checks already say GitHub did not answer
  }
  const fresh = request && Date.now() - request.at < REQUEST_SHOWN_MS;
  if (fresh && (!run || run.startedAt < request.at - CLOCK_SLACK_MS))
    return { state: 'waiting', commit: request.commit, startedAt: request.at, url: WORKFLOW_PAGE };
  return run;
}

/** GET /api/v1/admin/promotion */
export async function promotionView(env: Env): Promise<PromotionView> {
  if (!env.GITHUB_PROMOTE_TOKEN) return { available: false };
  const [live, pass, production, request] = await Promise.all([
    currentPublication(env, true),
    latestRecord(env, 'staging-pass'),
    latestRecord(env, 'production-release'),
    latest<{ commit: string }>(env, 'production.request')
  ]);
  const [commit, review, run] = await Promise.all([
    pass ? commitFacts(env, pass.commit) : null,
    pass && live ? reviewFacts(env, live.generation, pass.at) : null,
    latestRun(env, request)
  ]);
  const checks = promotionChecks({
    live: live && { generation: live.generation, releaseId: live.release_id, manifestKey: live.manifest_key },
    pass,
    production,
    commit,
    review
  });
  return {
    available: true,
    repository: REPOSITORY,
    staging: live && { generation: live.generation, releaseId: live.release_id, publishedAt: live.published_at },
    pass: pass && { commit: pass.commit, releaseId: pass.releaseId, at: pass.at },
    production: production && {
      commit: production.commit,
      releaseId: production.releaseId,
      generation: production.generation,
      at: production.at
    },
    checks,
    ready: checks.every((check) => check.ok) && !isUnderWay(run),
    run
  };
}

/**
 * POST /api/v1/admin/promotion { commit }: asks GitHub to run promote.yml for the commit the admin saw and confirmed,
 * if every check still holds. It only asks: the run waits for the owner to approve it on GitHub, which holds the
 * production keys (decision 0261), and checks everything again before it changes production. The release goes with
 * the commit, so an approval given hours later cannot publish a release staging has since replaced.
 */
export async function startPromotion(request: Request, env: Env, admin: User): Promise<Response> {
  const view = await promotionView(env);
  if (!view.available) throw new HttpError(404, 'NOT_FOUND');
  const body = await readJson<{ commit?: unknown }>(request);
  if (!view.pass || body.commit !== view.pass.commit)
    throw new HttpError(
      409,
      'STAGING_CHANGED',
      'Staging changed since this page loaded. Look again before you publish.'
    );
  if (isUnderWay(view.run))
    throw new HttpError(409, 'PUBLISH_RUNNING', 'A publish to production is already under way.');
  const failing = view.checks.find((check) => !check.ok);
  if (failing) throw new HttpError(409, 'NOT_READY', failing.detail ?? `${failing.label}: not yet.`);
  const started = await github(env, `/actions/workflows/${PROMOTE_WORKFLOW}/dispatches`, {
    method: 'POST',
    body: { ref: 'main', inputs: { commit: view.pass.commit, release: view.pass.releaseId } }
  });
  if (!started)
    throw new HttpError(502, 'GITHUB_UNAVAILABLE', 'GitHub does not have the publish workflow on main yet.');
  const { commit, releaseId } = view.pass;
  await recordEvent(env, admin.email, 'production.request', { commit, releaseId });
  const run: PromotionRun = { state: 'waiting', commit, startedAt: Date.now(), url: WORKFLOW_PAGE };
  return json({ ...view, ready: false, run } satisfies PromotionView, 202);
}
