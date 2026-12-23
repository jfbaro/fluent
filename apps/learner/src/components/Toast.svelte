<script lang="ts" module>
  /** Show feedback once and keep Study’s Undo clear of the next expression (0321). */
  import { fitText } from '@fluent/shared/fit-text';
  /** Give brief feedback on the last action, with Undo when available. */
  let message = $state<{
    text: string;
    action?: { label: string; run: () => void; compact?: boolean };
    id: number;
  } | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let counter = 0;

  /** How long a message stays, and a message with an action such as Undo (decision 0030) */
  const MESSAGE_MS = 4000;
  const ACTION_MS = 5000;

  export function toast(
    text: string,
    action?: { label: string; run: () => void; compact?: boolean },
    ms = action ? ACTION_MS : MESSAGE_MS
  ): void {
    if (timer) clearTimeout(timer);
    message = { text, action, id: ++counter };
    timer = setTimeout(() => (message = null), ms);
  }

  export function dismissToast(): void {
    message = null;
  }
</script>

<script lang="ts">
  import { player } from '../lib/audio.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';

  // Give Undo its full five seconds. A retry or a change of card can clear the problem in the meantime.
  const problem = $derived(message ? null : player.problem);
  $effect(() => {
    if (!problem) return;
    const timeout = setTimeout(() => (player.problem = null), MESSAGE_MS);
    return () => clearTimeout(timeout);
  });
</script>

<div class="host" role="status" aria-atomic="true">
  {#if message}
    {#key message.id}
      <div
        class="toast"
        class:compact={message.action?.compact}
        class:fitted={message.action?.compact !== undefined}
        use:fitText={{ min: 0.3 }}
      >
        <span class="whole-words" class:visually-hidden={message.action?.compact}>{message.text}</span>
        {#if message.action}
          <button
            onclick={() => {
              message?.action?.run();
              message = null;
            }}
          >
            {message.action.label}
          </button>
        {/if}
      </div>
    {/key}
  {:else if problem}
    <div class="toast fitted sound" use:fitText={{ min: 0.3, text: t(problem) }}>
      <span class="whole-words">{t(problem)}</span>
    </div>
  {/if}
</div>

<style>
  .host {
    position: fixed;
    inset: calc(env(safe-area-inset-top) + var(--topbar) + 8px) 0 calc(env(safe-area-inset-bottom) + 8px);
    align-items: flex-start;
    display: flex;
    justify-content: center;
    padding: 0 calc(var(--pad) / 2);
    pointer-events: none;
    z-index: 50;
  }
  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    max-width: 100%;
    max-height: 100%;
    flex-wrap: wrap;
    overflow: auto;
    gap: 8px;
    padding: 4px 16px;
    border-radius: 16px;
    background: var(--ink);
    color: var(--surface);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    font-weight: 400;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
    animation: drop var(--dur) var(--ease-out);
  }
  /* Leave the first line and its Play button clear, even at triple text (0321, 0457). */
  .fitted {
    font-size: clamp(var(--fs-action-min), calc(var(--fs-subhead) * var(--fit, 1)), var(--tap));
    line-height: 1.1;
  }
  .fitted:not([data-overfull]) {
    flex-wrap: nowrap;
    white-space: nowrap;
  }
  .sound {
    padding: var(--grid) calc(3 * var(--grid));
    text-align: center;
    text-wrap: balance;
  }
  .toast > * {
    max-width: 100%;
  }
  .toast:has(button) {
    padding-right: 4px;
  }
  .toast.compact {
    padding: 4px;
  }
  .toast button {
    flex-shrink: 0;
    min-height: var(--tap);
    min-width: var(--tap);
    padding: 0 12px;
    border-radius: 10px;
    color: inherit;
    background: rgba(127, 127, 127, 0.24);
    font-weight: 700;
  }
  @keyframes drop {
    from {
      transform: translate3d(0, -12px, 0);
      opacity: 0;
    }
  }
</style>
