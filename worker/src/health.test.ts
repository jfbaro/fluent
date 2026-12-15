import { addCount, addFault, addTiming, emptyDay, type UsageDay } from '@fluent/shared/usage';
import { describe, expect, it } from 'vitest';
import { buildHealth, generationOf, platformOf } from './health.ts';

const SAFARI = { browser: 'safari 26', os: 'ios 26', platform: 'ios' } as const;
const CHROME = { browser: 'chrome 143', os: 'android', platform: 'android' } as const;

function day(date: string, context: UsageDay['context'], build: (d: UsageDay) => void = () => undefined): UsageDay {
  const d = emptyDay(date);
  d.context = { ...context };
  build(d);
  return d;
}

describe('health of releases on phones (decision 0116)', () => {
  it('reads the generation and the browser a phone reports', () => {
    expect(generationOf('12·a1b2c3d4')).toBe(12);
    expect(generationOf(undefined)).toBe(0);
    expect(platformOf(day('2026-12-14', SAFARI))).toBe('safari 26 · ios 26');
    expect(platformOf(day('2026-12-14', { platform: 'android' }))).toBe('android');
    expect(platformOf(day('2026-12-14', {}))).toBe('unknown');
  });

  it('counts a crash or a launch that never finished for the release it happened on', () => {
    // Release 13 never started twice; the phone went back to 12 and reported both from there.
    const back = day('2026-12-14', { ...SAFARI, release: '12·aaaaaaaa' }, (d) => {
      addCount(d, 'launch.count', 3);
      addFault(d, { kind: 'launch', name: '', where: '', generation: 13 }, 2);
      addFault(d, { kind: 'rollback', name: '', where: '', generation: 13 });
      addFault(d, { kind: 'crash', name: '', where: 'study', generation: 12 });
    });
    const health = buildHealth([{ install: 'phone-1', data: back }]);
    expect(
      health.releases.map((r) => [r.key, r.launches, r.problems.launches, r.problems.offline, r.problems.crashes])
    ).toEqual([
      ['13', 0, 2, 1, 0],
      ['12', 3, 0, 0, 1]
    ]);
    expect(health.releases[0]?.phones).toBe(1);
  });

  it('takes the larger of a counter and its faults, so phones from before faults still count', () => {
    const old = day('2026-12-13', { platform: 'android', release: '11·bbbbbbbb' }, (d) => {
      addCount(d, 'error.js', 4);
      addCount(d, 'error.save', 1);
    });
    const now = day('2026-12-14', { ...CHROME, release: '12·cccccccc' }, (d) => {
      // Two script errors counted and kept with details, one more counted after the details ran out
      addCount(d, 'error.js', 3);
      addFault(d, { kind: 'script', name: 'TypeError', where: 'index-a.js:1:2', generation: 12 }, 2);
      // Listen keeps audio faults but not the counter
      addFault(d, { kind: 'audio', name: 'MediaDecode', where: 'listen', generation: 12 });
      addFault(d, { kind: 'worker', name: 'TypeError', where: 'sw.js:1:9', generation: 12 });
    });
    const health = buildHealth([
      { install: 'phone-1', data: old },
      { install: 'phone-2', data: now }
    ]);
    const byKey = Object.fromEntries(health.releases.map((r) => [r.key, r.problems]));
    expect(byKey['11']).toMatchObject({ errors: 4, saves: 1 });
    expect(byKey['12']).toMatchObject({ errors: 4, audio: 1, saves: 0 });
    expect(health.platforms.map((p) => p.key).sort()).toEqual(['android', 'chrome 143 · android']);
  });

  it('counts a failed save to the account as its own problem, and keeps why it failed (decision 0141)', () => {
    const phone = day('2026-12-15', { ...CHROME, release: '22·dddddddd' }, (d) => {
      addCount(d, 'launch.count', 2);
      addFault(d, { kind: 'sync', name: '', where: 'server', generation: 22 }, 2);
      addFault(d, { kind: 'sync', name: 'QuotaExceededError', where: 'local', generation: 22 });
      addFault(d, { kind: 'save', name: 'QuotaExceededError', where: 'rate', generation: 22 });
    });
    const health = buildHealth([{ install: 'phone-1', data: phone }]);
    // Not a failed save on the phone (a rating that could not be stored), which stays its own column
    expect(health.releases[0]?.problems).toMatchObject({ cloud: 3, saves: 1, errors: 0 });
    expect(health.faults.filter((f) => f.kind === 'sync').map((f) => [f.name, f.where, f.count])).toEqual([
      ['', 'server', 2],
      ['QuotaExceededError', 'local', 1]
    ]);
  });

  it('lists each fault once with its phones, releases and browsers, the most phones first', () => {
    const fault = { kind: 'save', name: 'QuotaExceededError', where: 'rate', generation: 12 } as const;
    const days = [
      { install: 'a', data: day('2026-12-13', { ...SAFARI, release: '12·x' }, (d) => addFault(d, fault, 3)) },
      {
        install: 'a',
        data: day('2026-12-14', { ...SAFARI, release: '13·y' }, (d) => addFault(d, { ...fault, generation: 13 }))
      },
      {
        install: 'b',
        data: day('2026-12-14', { ...CHROME, release: '13·y' }, (d) => addFault(d, { ...fault, generation: 13 }))
      },
      {
        install: 'b',
        data: day('2026-12-14', { ...CHROME, release: '13·y' }, (d) =>
          addFault(d, { kind: 'crash', name: '', where: 'listen-player', generation: 13 }, 5)
        )
      }
    ];
    const { faults } = buildHealth(days);
    expect(faults[0]).toEqual({
      kind: 'save',
      name: 'QuotaExceededError',
      where: 'rate',
      count: 5,
      phones: 2,
      generations: [13, 12],
      platforms: ['safari 26 · ios 26', 'chrome 143 · android']
    });
    expect(faults[1]).toMatchObject({ kind: 'crash', count: 5, phones: 1 });
  });

  it('sums launch times and late frames, and reads storage from each phone’s latest day', () => {
    const early = day(
      '2026-12-13',
      { ...SAFARI, release: '12·x', quotaMb: 1000, storageMb: 950, persisted: false, standalone: false },
      (d) => {
        addCount(d, 'launch.count');
        addTiming(d, 'launchMs', 300);
        addCount(d, 'frames.swipe.total', 100);
        addCount(d, 'frames.swipe.slow', 3);
      }
    );
    const later = day(
      '2026-12-14',
      {
        ...SAFARI,
        release: '12·x',
        quotaMb: 1000,
        storageMb: 500,
        persisted: true,
        standalone: true,
        updateWaits: 'space'
      },
      (d) => {
        addCount(d, 'launch.count');
        addTiming(d, 'launchMs', 2000);
        addCount(d, 'frames.nav.total', 50);
        addCount(d, 'frames.nav.slow', 1);
      }
    );
    const tab = day('2026-12-14', {
      ...SAFARI,
      release: '12·x',
      quotaMb: 100,
      storageMb: 95,
      persisted: false,
      standalone: false
    });
    const health = buildHealth([
      { install: 'a', data: early },
      { install: 'a', data: later },
      { install: 'b', data: tab }
    ]);
    const [release] = health.releases;
    expect(release?.launches).toBe(2);
    expect(release?.frames).toEqual({ total: 150, slow: 4 });
    expect(release?.launchMs.p50).not.toBeNull();
    expect(health.storage).toEqual({
      phones: 2,
      nearlyFull: 1,
      notPersisted: 1,
      iphoneTab: 1,
      waiting: { download: 0, 'sign-in': 0, space: 1 }
    });
  });

  it('has nothing to say without days', () => {
    expect(buildHealth([])).toEqual({
      releases: [],
      platforms: [],
      faults: [],
      storage: {
        phones: 0,
        nearlyFull: 0,
        notPersisted: 0,
        iphoneTab: 0,
        waiting: { download: 0, 'sign-in': 0, space: 0 }
      }
    });
  });
});
