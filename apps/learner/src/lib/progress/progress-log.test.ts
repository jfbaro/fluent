import { describe, expect, it } from 'vitest';
import { SYNCED_DEFAULTS } from '@fluent/shared/synced-settings';
import { LEGACY_AT, chosenBeforeSync, winningSettings } from './progress-log.ts';

/** A phone's settings as Settings loads them: every default filled in */
const DEFAULTS = { ...SYNCED_DEFAULTS, topics: [...SYNCED_DEFAULTS.topics], gestures: { ...SYNCED_DEFAULTS.gestures } };

describe('settings chosen before they followed the account (decision 0550)', () => {
  it('send the answer to Hide card’s question once, as chosen long ago, when it was given on this phone', () => {
    expect(chosenBeforeSync({ ...DEFAULTS, confirmHide: false, syncAt: {} })).toEqual([
      { k: 'setting', key: 'confirmHide', at: LEGACY_AT, value: false }
    ]);
  });

  it('send nothing for a setting never changed, or one that already has its time', () => {
    expect(chosenBeforeSync({ ...DEFAULTS, syncAt: {} })).toEqual([]);
    expect(chosenBeforeSync({ ...DEFAULTS, confirmHide: false, syncAt: { confirmHide: LEGACY_AT } })).toEqual([]);
    expect(chosenBeforeSync({ ...DEFAULTS, newPerDay: 15, syncAt: { newPerDay: Date.UTC(2026, 11, 1) } })).toEqual([]);
    expect(chosenBeforeSync({ syncAt: {} })).toEqual([]);
  });

  it('lose to an answer given since on another phone, and win over a phone that never answered', () => {
    const [old] = chosenBeforeSync({ ...DEFAULTS, confirmHide: false });
    const since = { k: 'setting', key: 'confirmHide', at: Date.UTC(2026, 11, 22), value: true } as const;
    expect(winningSettings({ ...DEFAULTS, confirmHide: false, syncAt: { confirmHide: LEGACY_AT } }, [since])).toEqual([
      since
    ]);
    expect(winningSettings({ ...DEFAULTS, syncAt: {} }, [old!])).toEqual([old]);
  });
});

describe('choices on Study, Pronunciation and Listen made before they followed the account (decision 0551)', () => {
  it('send each one changed on this phone once, as chosen long ago', () => {
    const swapped = { left: 'knew', right: 'missed', up: 'known', down: 'hide' } as const;
    const chosen = {
      ...DEFAULTS,
      speed: 0.75,
      gestures: swapped,
      listenShuffle: true,
      listenGuidance: 'minimal'
    } as const;
    expect(chosenBeforeSync({ ...chosen, syncAt: {} })).toEqual([
      { k: 'setting', key: 'speed', at: LEGACY_AT, value: 0.75 },
      { k: 'setting', key: 'gestures', at: LEGACY_AT, value: swapped },
      { k: 'setting', key: 'listenGuidance', at: LEGACY_AT, value: 'minimal' },
      { k: 'setting', key: 'listenShuffle', at: LEGACY_AT, value: true }
    ]);
  });

  it('count the default swipes in any order, and the default topics in any order, as never chosen', () => {
    const reordered = { down: 'hide', up: 'known', right: 'knew', left: 'missed' } as const;
    const topics = [...SYNCED_DEFAULTS.topics].reverse();
    expect(chosenBeforeSync({ ...DEFAULTS, gestures: reordered, topics, syncAt: {} })).toEqual([]);
  });
});
