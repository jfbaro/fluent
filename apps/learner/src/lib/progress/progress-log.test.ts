import { describe, expect, it } from 'vitest';
import { DEFAULT_TOPIC_CHOICES } from '@fluent/shared/catalog';
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import { LEGACY_AT, chosenBeforeSync, winningSettings } from './progress-log.ts';

/** A phone's settings as Settings loads them: every default filled in */
const DEFAULTS = {
  newPerDay: SCHEDULER_DEFAULTS.newCardsPerDay,
  topics: [...DEFAULT_TOPIC_CHOICES],
  retention: SCHEDULER_DEFAULTS.desiredRetention,
  maxInterval: SCHEDULER_DEFAULTS.maximumIntervalDays,
  confirmHide: true
};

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
