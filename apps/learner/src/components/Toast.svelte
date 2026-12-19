<script lang="ts" module>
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

<div class="host" role="status" aria-atomic="true">
  {#if message}
    {#key message.id}
      <div class="toast" class:compact={message.action?.compact}>
        <span class:visually-hidden={message.action?.compact}>{message.text}</span>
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
  {/if}
</div>

<style>
  .host {
    position: fixed;
    left: 0;
    right: 0;
    top: calc(env(safe-area-inset-top) + var(--topbar) + 6px);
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
    gap: 16px;
    padding: 6px 6px 6px 18px;
    border-radius: 16px;
    background: var(--ink);
    color: var(--surface);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    font-weight: 400;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
    animation: drop var(--dur) var(--ease-out);
  }
  /* A long message wraps beside its button; the button's label never breaks (decision 0106) */
  .toast.compact {
    padding: 6px;
  }
  .toast button {
    flex-shrink: 0;
    min-height: var(--tap);
    min-width: var(--tap);
    padding: 0 14px;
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
