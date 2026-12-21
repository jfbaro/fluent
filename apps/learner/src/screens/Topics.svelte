<script lang="ts">
  /** Settings › Topics: the topics new catalog cards come from (decision 0082) */
  import { TOPIC_CHOICES, type TopicChoice } from '@fluent/shared/catalog';
  import { overflows } from '../lib/overflow.ts';
  import Icon from '../components/Icon.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { ALWAYS_ON_TOPIC, BASIC_CHOICE, withTopic } from '../lib/study/new-card-choice.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';
  import { study } from '../lib/study/study.svelte.ts';

  const NAMES: Record<TopicChoice, StringKey> = {
    general: 'topicGeneral',
    operations: 'topicOperations',
    legal: 'topicLegal',
    basic: 'topicBasic'
  };
  const on = $derived(settings.prefs.topics);
</script>

<div class="screen">
  <TopBar title={t('topics')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll preferences" use:overflows>
      <ul class="rows">
        {#each TOPIC_CHOICES as topic (topic)}
          {@const fixed = topic === ALWAYS_ON_TOPIC}
          <!-- General always stays on, and says so instead of looking stuck (decisions 0191 and 0451). Basic starts off (0485). -->
          <ToggleRow
            label={t(NAMES[topic])}
            note={fixed ? t('topicAlwaysOn') : topic === BASIC_CHOICE ? t('topicBasicNote') : undefined}
            checked={fixed || on.includes(topic)}
            disabled={fixed}
            onchange={(value) => void study.setTopics(withTopic(on, topic, value))}
          />
        {/each}
      </ul>
      <p class="caption note">{t('topicsNote')}</p>
    </div>
  </div>
</div>
