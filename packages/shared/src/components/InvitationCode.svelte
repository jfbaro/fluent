<script lang="ts">
  /** Show the invitation as a readable code or a QR code for the other phone. */
  import { onMount } from 'svelte';
  import { groupedCode } from '../invitations.ts';
  let {
    code,
    url,
    qr,
    label,
    close,
    hint,
    onclose
  }: {
    code: string;
    url: string;
    qr: boolean;
    label: string;
    close: string;
    hint: string;
    onclose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  let canvas = $state<HTMLCanvasElement>();
  let fallback = $state(false);
  onMount(() => {
    dialog.showModal();
    if (qr)
      void import('uqr')
        .then(({ encode }) => {
          const { data, size } = encode(url, { border: 4 });
          const context = canvas?.getContext('2d');
          if (!context || !canvas) {
            fallback = true;
            return;
          }
          canvas.width = canvas.height = size * 12;
          context.fillStyle = 'white';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = 'black';
          data.forEach((line, y) =>
            line.forEach((dark, x) => {
              if (dark) context.fillRect(x * 12, y * 12, 12, 12);
            })
          );
        })
        .catch(() => {
          fallback = true;
        });
    return () => dialog.close();
  });
</script>

<dialog bind:this={dialog} aria-label={label} oncancel={onclose}>
  <button type="button" onclick={onclose}>{close}</button>
  <section>
    <p>{label}</p>
    {#if qr && !fallback}
      <canvas bind:this={canvas} aria-label={groupedCode(code)}></canvas>
    {:else}
      <strong dir="ltr">{groupedCode(code).replaceAll(' ', '\n')}</strong>
    {/if}
    <p>{new URL(url).host}<br />{hint}</p>
  </section>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    margin: 0;
    padding: max(16px, env(safe-area-inset-top)) var(--pad) max(16px, env(safe-area-inset-bottom));
    background: var(--page);
    color: var(--ink);
    width: 100%;
    height: 100%;
    max-height: none;
    max-width: none;
    border: 0;
    overflow: auto;
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
  }
  section {
    width: min(100%, 360px);
    text-align: center;
    margin: auto;
  }
  button {
    min-height: var(--tap);
    min-width: var(--tap);
    color: var(--accent-text);
    font-size: var(--fs-subhead);
    align-self: flex-start;
  }
  strong {
    font-size: min(18vw, var(--fs-numeral));
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
    white-space: pre;
    user-select: all;
  }
  p {
    font-size: var(--fs-subhead);
    line-height: 1.45;
    color: var(--ink-2);
    margin: 20px 0;
  }
  canvas {
    width: 100%;
    aspect-ratio: 1;
    height: auto;
    border-radius: var(--radius-control);
  }
</style>
