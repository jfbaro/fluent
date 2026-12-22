/**
 * Properties of what lets a release through (decisions 0061, 0063, 0081, 0108 and 0198): the checks GitHub reports for
 * a commit open the production gate exactly when the rules say, in any order and whatever ran again, and a release
 * manifest is trusted only when its shape is whole. A wrong answer here would publish a release nobody tested.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIMITS, RELEASE_SCHEMA, validateManifest, type ReleaseManifest } from '../../packages/shared/src/release.ts';
import { PROMOTE_JOB, checkProblems, rehearsalJob, type CheckRun } from '../../packages/shared/src/release-checks.ts';
import { runs } from './property-runs.ts';

const BROWSERS = ['chrome', 'safari'] as const;
const GENERATIONS = [7, 9, 12];
const FULL = 'Full release summary';
const journey = (browser: string, part: number) => `Every journey / ${browser}, part ${part}`;
const MUST_PASS = [FULL, ...BROWSERS.flatMap((b) => [1, 2, 3, 4, 5].map((p) => journey(b, p)))];
const NAMES = [
  ...MUST_PASS,
  ...BROWSERS.flatMap((b) => GENERATIONS.map((g) => rehearsalJob(b, g))),
  PROMOTE_JOB,
  'Staging verified',
  'Format, types, unused code, unit tests, build',
  'Smoke journeys',
  'Secrets in the whole history'
];
/** Checks GitHub lists under the commit that say nothing about it: a publish, and what staging serves (0513) */
const NOT_OF_THE_COMMIT = [
  PROMOTE_JOB,
  'Staging security / Authenticated headers',
  'Public staging release / Release and headers',
  'Staging verified',
  'Weekly security summary'
];
const GREEN = ['success', 'skipped', 'neutral'];

const attempt = fc.record({
  name: fc.constantFrom(...NAMES),
  status: fc.oneof({ weight: 8, arbitrary: fc.constant('completed') }, fc.constantFrom('queued', 'in_progress')),
  conclusion: fc.oneof(
    { weight: 8, arbitrary: fc.constant<string | null>('success') },
    fc.constantFrom<string | null>('failure', 'skipped', 'neutral', 'cancelled', 'timed_out', null)
  )
});

/** Check runs with unique ids, as GitHub numbers them: a run again has a higher id */
const checkRuns = fc.tuple(fc.array(attempt, { maxLength: 40 }), fc.boolean()).chain(([extra, whole]) => {
  // Often start from a whole green set, so the gate is open in many cases and one bad attempt closes it
  const base = whole
    ? [
        FULL,
        ...BROWSERS.flatMap((b) => [1, 2, 3, 4].map((p) => journey(b, p))),
        ...BROWSERS.flatMap((b) => GENERATIONS.map((g) => rehearsalJob(b, g)))
      ].map((name) => ({ name, status: 'completed', conclusion: 'success' as string | null }))
    : [];
  const all = [...base, ...extra];
  return fc
    .uniqueArray(fc.integer({ min: 1, max: 1_000_000 }), { minLength: all.length, maxLength: all.length })
    .map((ids) => all.map((run, i) => ({ ...run, id: ids[i]! }) as CheckRun));
});

/** The gate as the rules say it, worked out by looking up each check that must be there */
function gateOpen(runsOf: readonly CheckRun[], generations: readonly number[]): boolean {
  const latest = new Map<string, CheckRun>();
  for (const r of runsOf)
    if (!NOT_OF_THE_COMMIT.includes(r.name) && (!latest.has(r.name) || r.id > latest.get(r.name)!.id))
      latest.set(r.name, r);
  for (const r of latest.values()) {
    if (r.status !== 'completed') return false;
    const mustPass = MUST_PASS.includes(r.name) || r.name.startsWith('Update rehearsal / ');
    if (mustPass ? r.conclusion !== 'success' : !GREEN.includes(r.conclusion ?? '')) return false;
  }
  if (!latest.has(FULL)) return false;
  for (const b of BROWSERS) {
    for (const p of [1, 2, 3, 4]) if (!latest.has(journey(b, p))) return false;
    if (![...latest.keys()].some((n) => n.startsWith(`Update rehearsal / ${b} from generation `))) return false;
    for (const g of generations) if (!latest.has(rehearsalJob(b, g))) return false;
  }
  return true;
}

describe('the production gate', () => {
  const generations = fc.subarray(GENERATIONS);

  it('opens exactly when every required check passed in its latest attempt, in both browsers (C-UPDATES-11)', async () => {
    await fc.assert(
      fc.asyncProperty(checkRuns, generations, async (list, gens) => {
        expect(checkProblems(list, gens).length === 0).toBe(gateOpen(list, gens));
      }),
      runs(1000)
    );
  });

  it('says the same whatever order GitHub lists the checks in, and a publish or a check of staging never counts', async () => {
    await fc.assert(
      fc.asyncProperty(
        checkRuns,
        generations,
        fc.array(
          fc.record({
            name: fc.constantFrom(...NOT_OF_THE_COMMIT),
            status: fc.constantFrom('completed', 'in_progress'),
            conclusion: fc.constantFrom('failure', null)
          }),
          {
            maxLength: 3
          }
        ),
        async (list, gens, others) => {
          const problems = checkProblems(list, gens).sort();
          expect(checkProblems([...list].reverse(), gens).sort()).toEqual(problems);
          const top = Math.max(0, ...list.map((r) => r.id));
          const withOthers = [...list, ...others.map((other, i) => ({ ...other, id: top + 1 + i }))];
          expect(checkProblems(withOthers, gens).sort()).toEqual(problems);
        }
      ),
      runs(500)
    );
  });

  it('a newer failed attempt of a required check always closes an open gate (C-UPDATES-11)', async () => {
    await fc.assert(
      fc.asyncProperty(checkRuns, generations, fc.constantFrom(...MUST_PASS.slice(0, 9)), async (list, gens, name) => {
        fc.pre(checkProblems(list, gens).length === 0);
        const top = Math.max(0, ...list.map((r) => r.id));
        const failed = { id: top + 1, name, status: 'completed', conclusion: 'failure' };
        expect(checkProblems([...list, failed], gens).length).toBeGreaterThan(0);
      }),
      runs(300)
    );
  });
});

const hex = (length: number) =>
  fc.string({ unit: fc.constantFrom(...'0123456789abcdef'), minLength: length, maxLength: length });
const path = fc.stringMatching(/^\/[a-z0-9-]{1,10}\/[a-z0-9.-]{1,12}$/).filter((p) => !p.includes('..'));

/** A manifest the build could write */
const manifest: fc.Arbitrary<ReleaseManifest> = fc
  .record({
    releaseId: fc.integer({ min: 12, max: 64 }).chain(hex),
    assets: fc.uniqueArray(
      fc.record({ url: path, sha256: hex(64), bytes: fc.integer({ min: 0, max: 400_000 }), required: fc.boolean() }),
      { selector: (a) => a.url, minLength: 3, maxLength: 30 }
    ),
    picks: fc.array(fc.nat(), { minLength: 6, maxLength: 6 }),
    listen: fc.option(fc.constantFrom('google-charon', 'v2'), { nil: undefined }),
    repeat: fc.nat()
  })
  .map(({ releaseId, assets, picks, listen, repeat }) => {
    const url = (i: number) => assets[picks[i]! % assets.length]!.url;
    const listed = assets.map((a) => ({ ...a, kind: 'script' as const, type: 'text/javascript' }));
    // The same file listed twice with the same digest is allowed
    const again = listed[repeat % listed.length]!;
    return {
      schema: RELEASE_SCHEMA,
      releaseId,
      builtAt: '2026-12-20T00:00:00Z',
      minWorkerProtocol: 1,
      localDataSchema: { readMin: 1, readMax: 2, write: 1 },
      apiContract: 1,
      assets: [...listed, { ...again }],
      content: {
        catalog: url(0),
        audioIndex: url(1),
        locales: { 'pt-BR': url(2), es: url(3), fr: url(4) },
        ...(listen ? { listen: { voice: listen, locales: { en: url(5) } } } : {})
      },
      stats: { cards: 1, audioClips: 0, audioBytes: 0, requiredBytes: 0 }
    } as ReleaseManifest;
  });

/** One thing wrong with an otherwise whole manifest */
const corruptions: ((m: ReleaseManifest, n: number) => void)[] = [
  (m) => void ((m as { schema: number }).schema = 2),
  (m) => void (m.releaseId = m.releaseId.slice(0, 11)),
  (m) => void (m.releaseId = m.releaseId.toUpperCase() + 'G'),
  (m, n) => void (m.assets[n % m.assets.length]!.sha256 = 'A'.repeat(64)),
  (m, n) => void (m.assets[n % m.assets.length]!.url = '/a/../b'),
  (m, n) => void (m.assets[n % m.assets.length]!.url = 'no-slash.js'),
  (m, n) => void (m.assets[n % m.assets.length]!.url += '?v=1'),
  (m, n) => void (m.assets[n % m.assets.length]!.bytes = -1),
  (m, n) => void (m.assets[n % m.assets.length]!.bytes = 1.5),
  (m, n) => void (m.assets[n % m.assets.length]!.bytes = LIMITS.maxAssetBytes + 1),
  (m, n) => void m.assets.push({ ...m.assets[n % m.assets.length]!, sha256: 'f'.repeat(64) }),
  (m) => void (m.content.catalog = '/not/listed.json'),
  (m) => void (m.content.locales.es = '/not/listed.json'),
  (m) => void (m.content.listen = { voice: 'Bad Voice', locales: {} }),
  (m) => void (m.content.listen = { voice: 'ok', locales: { de: m.content.catalog } as never }),
  (m) => void (m.assets = Array.from({ length: LIMITS.maxAssets + 1 }, () => m.assets[0]!)),
  (m) =>
    void m.assets.push(
      ...Array.from({ length: 3 }, (_, i) => ({ ...m.assets[0]!, url: `/big/${i}`, bytes: 25_000_000, required: true }))
    )
];

describe('a release manifest', () => {
  it('a whole manifest is trusted, also after a trip through JSON', async () => {
    await fc.assert(
      fc.asyncProperty(manifest, async (m) => {
        expect(validateManifest(m)).toBe(m);
        expect(() => validateManifest(JSON.parse(JSON.stringify(m)))).not.toThrow();
      }),
      runs(300)
    );
  });

  it('one thing wrong is enough to refuse it (C-UPDATES-04)', async () => {
    await fc.assert(
      fc.asyncProperty(manifest, fc.integer({ min: 0, max: corruptions.length - 1 }), fc.nat(), async (m, which, n) => {
        const broken = structuredClone(m);
        corruptions[which]!(broken, n);
        expect(() => validateManifest(broken)).toThrow(/^manifest: /);
      }),
      runs(500)
    );
  });

  it('anything else is refused with an error, never taken in', async () => {
    await fc.assert(
      fc.asyncProperty(fc.oneof(fc.jsonValue(), fc.anything()), async (value) => {
        let accepted = false;
        try {
          validateManifest(value);
          accepted = true;
        } catch (error) {
          expect(error).toBeInstanceOf(Error);
        }
        expect(accepted).toBe(false);
      }),
      runs(1000)
    );
  });
});
