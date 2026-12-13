<script lang="ts">
  /**
   * The learner profile's suggestion of a different number of new cards per day, on Progress (decisions 0023 and
   * 0065). It changes nothing until the learner taps it.
   */
  import { t } from '../lib/i18n.svelte.ts';
  import type { LearnerProfile, NewPerDaySuggestion } from '../lib/profile.ts';

  let {
    suggestion,
    profile,
    target,
    onaccept,
    ondismiss
  }: {
    suggestion: NewPerDaySuggestion;
    profile: LearnerProfile;
    /** The learner's desired retention, 0 to 1 */
    target: number;
    onaccept: () => void;
    ondismiss: () => void;
  } = $props();

  const percent = (share: number) => Math.round(share * 100);

  const body = $derived.by(() => {
    const days = { finished: profile.planDays?.finished ?? 0, days: profile.planDays?.used ?? 0 };
    const recall = profile.recall ? percent(profile.recall.rate) : null;
    if (suggestion.why === 'forgetting')
      return t('suggestForgetting', { recall: recall ?? 0, target: percent(target) });
    if (suggestion.why === 'unfinished') return t('suggestUnfinished', days);
    return recall === null ? t('suggestDoingWellNoRecall', days) : t('suggestDoingWell', { ...days, recall });
  });
</script>

<section class="suggestion">
  <p class="title">{t(suggestion.why === 'doingWell' ? 'suggestMoreTitle' : 'suggestFewerTitle')}</p>
  <p class="body">{body}</p>
  <button class="btn-primary" onclick={onaccept}>{t('suggestTry', { n: suggestion.newPerDay })}</button>
  <button class="btn-text later" onclick={ondismiss}>{t('notNow')}</button>
</section>

<style>
  .suggestion {
    margin: 28px 0 0;
    padding: 20px 20px 10px;
    border-radius: var(--radius-control);
    background: var(--accent-soft);
  }
  .title {
    margin: 0;
    font-size: var(--fs-row);
    font-weight: 700;
    letter-spacing: var(--track-text);
  }
  .body {
    margin: 6px 0 16px;
    font-size: var(--fs-subhead);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .later {
    display: block;
    margin: 6px auto 0;
  }
</style>
