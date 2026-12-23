import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../local-files.mjs';
import { MAP, areasOf, planFor } from './areas.mjs';

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter((path) => path && existsSync(join(ROOT, path)));
const journeys = readdirSync(join(ROOT, 'tests/browser'))
  .filter((file) => file.endsWith('.spec.ts'))
  .map((file) => file.replace('.spec.ts', ''));

describe('the map of areas (0511)', () => {
  it('times every file of journeys and no file that is gone', () => {
    expect(Object.keys(MAP.journeys).sort()).toEqual(journeys.sort());
  });

  it('gives every file of journeys to an area, so some change runs it before Full does', () => {
    const covered = new Set(Object.values(MAP.areas).flat());
    expect(journeys.filter((journey) => !covered.has(journey))).toEqual([]);
    expect([...covered].filter((journey) => journey !== '*' && !journeys.includes(journey))).toEqual([]);
  });

  it('names only paths and areas that exist', () => {
    expect(Object.keys(MAP.folders).filter((entry) => !files.some((path) => path.startsWith(entry)))).toEqual([]);
    const named = [...Object.values(MAP.folders).flat(), ...MAP.rehearse];
    expect(named.filter((area) => !(area in MAP.areas))).toEqual([]);
  });

  it('gives every file of the apps, the Worker and the shared package an area with journeys', () => {
    const source = files.filter((path) => /^(apps|worker|packages)\//.test(path) && !/\.test\.ts$/.test(path));
    expect(source.length).toBeGreaterThan(200);
    const unproven = source.filter((path) => planFor([path]).journeys.length === 0 && !planFor([path]).rehearse);
    expect(unproven).toEqual([]);
  });

  it('takes the longest matching path', () => {
    expect(areasOf('apps/learner/src/lib/listen/listen-pass.ts')).toEqual(['listen']);
    expect(areasOf('apps/learner/src/lib/brand-new.ts')).toEqual(['shell']);
    expect(areasOf('README.md')).toEqual(['docs']);
    expect(areasOf('some-new-file')).toEqual(['tools']);
  });
});

describe('what a pull request runs', () => {
  it('would have run the journeys that Full found red on 21 December', () => {
    // 0464 changed the drag on the card and broke Translate; 0410 changed the order of Listen
    expect(planFor(['apps/learner/src/screens/Study.svelte']).journeys).toContain('study');
    expect(planFor(['apps/learner/src/lib/listen/listen-pass.ts']).journeys).toEqual(['audio', 'listen']);
  });

  it('runs every journey when the frame or a style every screen shares changes, and no update rehearsal (0586)', () => {
    // 0544 lifted the tab bar in base.css and TabBar.svelte, and only Full ran the Progress journey that it broke
    for (const path of [
      'apps/learner/index.html',
      'apps/learner/src/App.svelte',
      'apps/learner/src/components/Sheet.svelte',
      'apps/learner/src/components/TabBar.svelte',
      'apps/learner/src/components/Toast.svelte',
      'apps/learner/src/components/TopBar.svelte',
      'apps/learner/src/styles/base.css',
      'packages/shared/src/base.css',
      'packages/shared/src/fonts/inter-latin-opsz.woff2',
      'packages/shared/src/line-breaks.css',
      'packages/shared/src/tokens.css'
    ]) {
      expect(planFor([path]).journeys, path).toEqual([...journeys].sort());
      expect(planFor([path]).rehearse, path).toBe(false);
    }
    // A part that some screens use still runs only theirs
    expect(planFor(['apps/learner/src/components/BarChart.svelte']).journeys).not.toContain('listen');
  });

  it('runs a changed file of journeys itself, unless it was deleted', () => {
    expect(planFor(['tests/browser/share.spec.ts']).journeys).toEqual(['share']);
    expect(planFor(['tests/browser/share.spec.ts'], () => false).journeys).toEqual([]);
  });

  it('runs nothing beyond smoke for documents', () => {
    expect(planFor(['docs/README.md'])).toEqual({
      areas: ['docs'],
      journeys: [],
      parts: [],
      rehearse: false,
      catalog: false
    });
  });

  it('runs nothing beyond smoke for unit tests, which every pull request runs whole (0581)', () => {
    const tests = [
      'worker/src/release/objects.test.ts',
      'tools/release/sites.test.mjs',
      'tools/audio/test_audio_tools.py',
      'tests/properties/study.test.ts'
    ];
    expect(planFor(tests)).toMatchObject({ areas: ['tools'], journeys: [], rehearse: false });
    expect(planFor([...tests, 'worker/src/release/objects.ts']).rehearse).toBe(true);
  });

  it('reads the published catalog again when it changes, and no journey that has its own (0512)', () => {
    expect(planFor(['content/catalog/catalog.csv'])).toMatchObject({ journeys: [], catalog: true });
    expect(planFor(['tests/fixtures/catalog.csv']).journeys).toEqual([...journeys].sort());
  });

  it('runs every journey and the update rehearsal when the dependencies change', () => {
    const plan = planFor(['package-lock.json']);
    expect(plan.journeys).toEqual([...journeys].sort());
    expect(plan.rehearse).toBe(true);
    expect(plan.parts).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('rehearses the update for the service worker, publication and migrations', () => {
    for (const path of [
      'apps/learner/src/sw/service-worker.ts',
      'worker/src/release/publication.ts',
      'worker/migrations/0001_initial.sql',
      'tools/release/publish.mjs'
    ])
      expect(planFor([path]).rehearse, path).toBe(true);
    expect(planFor(['apps/learner/src/screens/Library.svelte']).rehearse).toBe(false);
  });
});
