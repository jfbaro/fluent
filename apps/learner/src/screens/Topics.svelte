<script lang="ts">
  /** Settings › Topics: the topics new catalog cards come from (decision 0082) */
  import { TOPICS, type Topic } from '@fluent/shared/catalog';
  import { overflows } from '../lib/overflow.ts';
  import Icon from '../components/Icon.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { withTopic } from '../lib/study/new-card-choice.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';
  import { study } from '../lib/study/study.svelte.ts';

  const NAMES: Record<Topic, StringKey> = {
    general: 'topicGeneral',
    operations: 'topicOperations',
    legal: 'topicLegal'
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
        {#each TOPICS as topic (topic)}
          {@const last = on.length === 1 && on.includes(topic)}
          <!-- The last topic on cannot go off; it says why instead of looking stuck (decision 0191) -->
          <ToggleRow
            label={t(NAMES[topic])}
            note={last ? t('topicLastOn') : undefined}
            checked={on.includes(topic)}
            disabled={last}
            onchange={(value) => void study.setTopics(withTopic(on, topic, value))}
          />
        {/each}
      </ul>
      <p class="caption note">{t('topicsNote')}</p>
    </div>
  </div>
</div>
