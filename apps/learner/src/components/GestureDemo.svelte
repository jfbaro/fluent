<script lang="ts">
  /**
   * The gesture demonstration over the study card (decision 0290): a hand drawn like the app's icons taps the card so
   * it turns, pulls it toward each swipe so the card names what that swipe does, and taps it back. The steps and their
   * motion come from lib/study/gesture-demo.ts; this component plays them. It never acts: no rating, no reveal, no hide.
   *
   * A touch anywhere on the screen, a key or Skip stops it at once (Study calls `stop`). The hand is decoration and is
   * hidden from assistive technology; the screen reader hears the card and its buttons as always.
   */
  import { onMount } from 'svelte';
  import {
    DEMO_HOLD_MS,
    demoSteps,
    handFade,
    pullFor,
    swipeMotion,
    tapMotion,
    type DemoStep
  } from '../lib/study/gesture-demo.ts';
  import type { Exit, SwipeLayout } from '../lib/study/gestures.ts';
  import { DUR_FAST_MS, DUR_SLOW_MS, EASE_OUT } from '../lib/motion.ts';
  import { prefersReducedMotion } from '../lib/platform/platform.ts';
  import { headroomOf } from '../lib/study/swipe.ts';

  let {
    card,
    layout,
    verticalAllowed,
    turn,
    label,
    onend
  }: {
    /** The study card the hand works on */
    card: HTMLElement;
    layout: SwipeLayout;
    /** Whether up and down are the card's now: its text fits (decision 0059) */
    verticalAllowed: boolean;
    /** Turns the card to its other face, as a tap does, without revealing anything to the session */
    turn: () => Promise<void>;
    /** The card's label for a swipe, the one a drag shows */
    label: (way: Exit) => HTMLElement | null;
    /** The demonstration ended: played to its end, or stopped */
    onend: (how: 'watched' | 'stopped') => void;
  } = $props();

  let ghost: HTMLDivElement;
  let move: HTMLDivElement;
  let ring: HTMLDivElement;
  let hand: SVGSVGElement;
  /** Where the hand rests: the middle of the card, in px from the top left of the screen */
  let restX = $state(0);
  let restY = $state(0);

  let running: Animation[] = [];
  let turning: Promise<void> | null = null;
  let ended = false;
  let stopping = false;

  function animate(el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation {
    const a = el.animate(keyframes, options);
    running.push(a);
    return a;
  }

  /** Waits for `motions`; throws if the demonstration is stopped meanwhile, which cancels them */
  async function together(motions: Animation[]): Promise<void> {
    try {
      await Promise.all(motions.map((a) => a.finished));
    } finally {
      running = running.filter((a) => !motions.includes(a));
    }
  }

  /** A still moment between steps, as an animation with no keyframes, so stopping ends it too */
  const pause = (ms: number) => together([animate(ghost, [], { duration: ms })]);

  async function tap(still: boolean): Promise<void> {
    const { down, up } = tapMotion(still);
    const opts = { duration: down.duration, fill: 'forwards' } as const;
    await together([animate(hand, down.press, opts), animate(ring, down.ring, opts)]);
    turning = turn();
    await together([animate(hand, up.press, opts), animate(ring, up.ring, opts)]);
    await turning;
    turning = null;
  }

  async function swipe(way: Exit, still: boolean): Promise<void> {
    const motion = swipeMotion(pullFor(way, card.offsetWidth, headroomOf(card)), still);
    const opts = { duration: motion.duration };
    const name = label(way);
    await together([
      animate(move, motion.hand, opts),
      animate(hand, motion.press, opts),
      animate(ring, motion.ring, opts),
      ...(motion.card ? [animate(card, motion.card, opts)] : []),
      ...(name ? [animate(name, motion.label, opts)] : [])
    ]);
  }

  async function play(steps: DemoStep[], still: boolean): Promise<void> {
    const arrive = handFade('in', still);
    await together([animate(ghost, arrive.keyframes, arrive.options)]);
    await pause(DEMO_HOLD_MS);
    for (const step of steps) {
      if (step.kind === 'turn') await tap(still);
      else await swipe(step.way, still);
      await pause(DUR_SLOW_MS);
    }
    const leave = handFade('out', still);
    await together([animate(ghost, leave.keyframes, leave.options)]);
  }

  function end(how: 'watched' | 'stopped'): void {
    if (ended) return;
    ended = true;
    onend(how);
  }

  /**
   * Stops the demonstration where it is: the hand fades, and the card and its label go back to rest from where they
   * were, quickly, as a drag let go short of acting does. A turn under way is let finish, so the card is never left
   * edge-on.
   */
  export async function stop(): Promise<void> {
    if (ended || stopping) return;
    stopping = true;
    const moving = running.filter((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      return target && !ghost.contains(target);
    });
    const from = moving.map((a) => {
      const target = (a.effect as KeyframeEffect).target as HTMLElement;
      const style = getComputedStyle(target);
      return { target, transform: style.transform, opacity: style.opacity };
    });
    for (const a of running) a.cancel();
    running = [];
    const still = prefersReducedMotion();
    const settle = { duration: still ? 0 : DUR_FAST_MS, easing: EASE_OUT };
    for (const { target, transform, opacity } of from)
      target.animate(
        target === card
          ? [{ transform }, { transform: 'none' }]
          : [{ opacity }, { opacity: getComputedStyle(target).opacity }],
        settle
      );
    ghost.animate([{ opacity: getComputedStyle(ghost).opacity }, { opacity: 0 }], { ...settle, fill: 'forwards' });
    await turning?.catch(() => undefined);
    end('stopped');
  }

  onMount(() => {
    const box = card.getBoundingClientRect();
    restX = box.left + box.width / 2;
    restY = box.top + box.height / 2;
    const still = prefersReducedMotion();
    void play(demoSteps(layout, verticalAllowed), still).then(
      () => end('watched'),
      // Stopped: stop() cancelled it and ends it. Anything else leaves the card as a stop does, never covered.
      () => void stop()
    );
    return () => {
      for (const a of running) a.cancel();
      end('stopped');
    };
  });
</script>

<!-- A touch anywhere stops the demonstration; it never reaches the card, so it never turns, rates or hides it -->
<div class="catcher" aria-hidden="true" onpointerdown={() => void stop()}></div>
<div class="ghost" style:left="{restX}px" style:top="{restY}px" aria-hidden="true" bind:this={ghost}>
  <div class="move" bind:this={move}>
    <div class="ring" bind:this={ring}></div>
    <!-- Drawn on the icons' 24-point grid and line (Icon.svelte); its fingertip is where the touch is -->
    <svg class="hand" viewBox="0 0 24 24" bind:this={hand}>
      <path
        class="palm"
        d="M6 14V4a2 2 0 0 1 4 0v5a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L6 14Z"
      />
      <path d="M10 9v3M14 10v2.5M18 11v2" />
    </svg>
  </div>
</div>

<style>
  .catcher {
    position: fixed;
    inset: 0;
    z-index: 30;
    touch-action: none;
  }
  .ghost {
    position: fixed;
    z-index: 31;
    width: 0;
    height: 0;
    opacity: 0;
    pointer-events: none;
  }
  .move {
    position: absolute;
    left: 0;
    top: 0;
    will-change: transform;
  }
  /* Where the fingertip touches: a soft disc in the accent, as a touch shows in a screen recording */
  .ring {
    position: absolute;
    left: -22px;
    top: -22px;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 45%, transparent);
    opacity: 0;
  }
  /* 60 pt; the fingertip, at (8, 2.6) on the grid, sits on the touch */
  .hand {
    position: absolute;
    left: -20px;
    top: -6.5px;
    width: 60px;
    height: 60px;
    overflow: visible;
    transform-origin: 20px 6.5px;
    fill: none;
    stroke: var(--accent-text);
    stroke-width: 0.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .palm {
    fill: var(--accent-soft);
  }
</style>
