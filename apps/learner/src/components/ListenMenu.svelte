<script lang="ts">
  import Icon from './Icon.svelte';
  import { formatSpeed, t } from '../lib/i18n.svelte.ts';
  import { SPEED_CHOICES, THINK_CHOICES } from '../lib/listen-choices.ts';
  import { listen } from '../lib/listen-player.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';

  let { anchor, think, close }: { anchor: HTMLButtonElement; think: boolean; close: () => void } = $props();
  let dialog: HTMLDialogElement;
  const label = $derived(think ? t('timeToThink') : t('playbackSpeed'));
  const current = $derived(think ? settings.prefs.listenThink : settings.prefs.listenSpeed);

  $effect(() => {
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      dialog.style.bottom = innerHeight - rect.top + 'px';
      dialog.style.maxHeight = rect.top + 'px';
      if (think) dialog.style.left = rect.left + 'px';
      else dialog.style.right = innerWidth - rect.right + 'px';
    };
    position();
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  });

  function move(e: KeyboardEvent) {
    const items = Array.from(dialog.querySelectorAll('button'));
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const last = items.length - 1;
    const next: Record<string, number> = {
      Home: 0,
      End: last,
      ArrowUp: i > 0 ? i - 1 : last,
      ArrowDown: i < last ? i + 1 : 0
    };
    if (e.key === 'Tab') return dialog.close();
    const index = next[e.key];
    if (index === undefined) return;
    e.preventDefault();
    items[index]?.focus();
  }

  async function choose(i: number) {
    dialog.close();
    if (think) await settings.set('listenThink', THINK_CHOICES[i]!);
    else await settings.set('listenSpeed', SPEED_CHOICES[i]!);
    listen.choicesChanged();
  }
</script>

<!-- A native dialog keeps focus here and handles Escape. Only a tap outside the menu hits the backdrop. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<dialog
  bind:this={dialog}
  aria-label={label}
  onclose={() => {
    anchor.focus({ preventScroll: true });
    close();
  }}
  onclick={(e) => {
    if (e.target === dialog) dialog.close();
  }}
>
  <div role="menu" aria-label={label} tabindex="-1" onkeydown={move}>
    {#each think ? THINK_CHOICES : SPEED_CHOICES as value, i}
      <button role="menuitemradio" aria-checked={current === value} tabindex="-1" onclick={() => void choose(i)}>
        {think ? t('secondsShort', { n: value }) : formatSpeed(value)}
        {#if current === value}<Icon name="check" size={20} />{/if}
      </button>
    {/each}
    {#if think}
      <button
        role="menuitem"
        tabindex="-1"
        onclick={() => {
          dialog.close();
          void listen.replayInstructions();
        }}
      >
        {t('replayInstructions')}
      </button>
    {/if}
    <button role="menuitem" tabindex="-1" onclick={() => dialog.close()}>{t('close')}</button>
  </div>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    border: var(--menu-line) solid var(--line);
    border-radius: var(--radius-control);
    box-shadow: var(--menu-shadow);
    background: var(--surface);
    color: var(--ink);
    min-width: calc(3.5 * var(--tap));
    max-width: calc(100% - 2 * (var(--pad) + var(--inset)));
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    background: transparent;
  }
  button {
    display: flex;
    width: 100%;
    min-height: var(--tap);
    padding: var(--inset) var(--radius-field);
    align-items: center;
    justify-content: space-between;
    text-align: left;
    gap: var(--inset);
    font-size: var(--fs-subhead);
    font-variant-numeric: tabular-nums;
  }
  button + button {
    border-top: var(--menu-line) solid var(--line);
  }
  button:focus-visible,
  button:active {
    background: var(--field);
    outline-offset: calc(-0.5 * var(--inset));
  }
  [aria-checked='true'] {
    color: var(--accent-text);
    font-weight: 600;
  }
</style>
