<script lang="ts">
  /** iPhone: how to add Fluent to the Home Screen, since Safari has no one-tap install (decision 0019). */
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { t } from '../lib/i18n.svelte.ts';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();
</script>

<Sheet {open} {onclose} label={t('installStepsTitle')}>
  <h2 class="sheet-title">{t('installStepsTitle')}</h2>
  <ol class="steps">
    <li><span class="mark"><Icon name="share" size={22} /></span>{t('installStep1')}</li>
    <li><span class="mark"><Icon name="plus" size={22} /></span>{t('installStep2')}</li>
    <li><span class="mark"><Icon name="phone" size={22} /></span>{t('installStep3')}</li>
  </ol>
  <p class="sheet-body note">{t('installStepsNote')}</p>
  <button class="btn-primary sheet-cta" onclick={onclose}>{t('gotIt')}</button>
</Sheet>

<style>
  .steps {
    list-style: none;
    margin: 4px 0 18px;
    padding: 0;
    display: grid;
    gap: 16px;
  }
  .steps li {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: var(--fs-row);
    line-height: 1.35;
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--chip);
    color: var(--accent-text);
  }
  .note {
    color: var(--ink-2);
  }
</style>
