<script lang="ts">
  /** Today's answers, each with its swipe's arrow and count: in Today's plan, and in the summary at the end of a round */
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { RATING_LABELS, SWIPE_ICONS, actionOf, type Exit } from '../lib/study/gestures.ts';
  import { study } from '../lib/study/study.svelte.ts';

  /** `answered`: Hide appears only once something was hidden */
  let { answered = false }: { answered?: boolean } = $props();

  const WAYS: readonly Exit[] = ['left', 'up', 'right', 'down'];
  const rows = $derived(
    WAYS.map((way) => ({ way, kind: actionOf(settings.prefs.gestures, way) })).filter(
      ({ kind }) => !answered || kind !== 'hide' || study.answers.hide > 0
    )
  );
</script>

<ul class="rows answers" aria-label={t('todaysAnswers')}>
  {#each rows as { way, kind } (way)}
    <li class="row" data-kind={kind}>
      <Icon name={SWIPE_ICONS[way]} size={22} stroke={2.4} />
      <span class="answer-name whole-words">{t(kind === 'hide' ? 'hiddenToday' : RATING_LABELS[kind])}</span>
      <span class="answer-count">{study.answers[kind]}</span>
    </li>
  {/each}
</ul>

<style>
  .answers {
    margin: 4px 0 14px;
  }
  .answers .row {
    gap: 14px;
    font-size: var(--fs-row);
    color: var(--act-knew);
  }
  .answers .row[data-kind='missed'] {
    color: var(--act-missed);
  }
  .answers .row[data-kind='hide'] {
    color: var(--act-hide);
  }
  /* A long name at large text gets smaller before it breaks ("Retrouvé", fit-text.ts) */
  .answer-name {
    flex: 1;
    min-width: 0;
    color: var(--ink);
  }
  .answer-count {
    color: var(--ink);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
</style>
