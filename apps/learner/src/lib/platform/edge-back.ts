/**
 * Edge swipe back for the installed iPhone app (docs/decisions/0012-gestures.md).
 *
 * iOS gives a home-screen web app no back gesture, so a drag that starts at the left edge pulls the
 * current screen to the right and reveals the previous one underneath, like a native navigation stack.
 * Android has a system back gesture and Safari tabs have their own, so this runs only in the installed
 * iOS app. Pointer moves write transforms directly; no Svelte state changes while the finger moves.
 */
import { EASE_OUT } from '../motion.ts';
import { platform, prefersReducedMotion, standalone } from './platform.ts';

const EDGE = 24;
const SLOP = 10;
const COMMIT_SHARE = 0.35;
const COMMIT_VELOCITY = 0.45; // px per ms

export function edgeBackSupported(): boolean {
  return platform() === 'ios' && standalone();
}

export interface EdgeBackOptions {
  /** Whether the current screen can go back by gesture right now */
  enabled: () => boolean;
  /** The drag started: render the previous screen under the current one; resolves with its element */
  reveal: () => Promise<HTMLElement | null>;
  /** The current screen's layer */
  current: () => HTMLElement | null;
  /** Released past the threshold: navigate back from this progress (0..1) */
  commit: (progress: number) => false | void;
  /** Released short: the drag animated back to rest and the underlay can go */
  cancel: () => void;
}

function underStyle(el: HTMLElement, p: number): void {
  el.style.transform = `translate3d(${-(1 - p) * 28}%, 0, 0)`;
  el.style.opacity = String(0.65 + 0.35 * p);
}

function topStyle(el: HTMLElement, dx: number, p: number): void {
  el.style.transform = `translate3d(${dx}px, 0, 0)`;
  // The edge shade is a narrow pre-painted strip (App.svelte .layer::before); only its opacity changes.
  el.style.setProperty('--edge-shade', String(1 - p));
}

export function edgeBack(node: HTMLElement, options: EdgeBackOptions) {
  let opts = options;
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let width = 1;
  let dragging = false;
  let top: HTMLElement | null = null;
  let under: HTMLElement | null = null;
  let frame = 0;
  let gestures = 0;
  const samples: { x: number; t: number }[] = [];

  // The stack fills the viewport. Its width is read once when a drag starts, and again only if the viewport changes
  // while the finger is down (rotation, Safari's bars): never in paint() and never at release.
  const measureWidth = () => Math.max(1, node.clientWidth || innerWidth);
  function onResize(): void {
    width = measureWidth();
    if (!frame) frame = requestAnimationFrame(paint);
  }
  /** The drag has ended or never started: nothing more to follow */
  function endDrag(): void {
    dragging = false;
    removeEventListener('resize', onResize);
  }

  function paint(): void {
    frame = 0;
    if (!top) return;
    const p = Math.min(1, Math.max(0, dx / width));
    topStyle(top, dx, p);
    if (under) underStyle(under, p);
  }

  function onDown(e: PointerEvent): void {
    if (pointerId !== null || !e.isPrimary || e.clientX > EDGE || !opts.enabled()) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    dragging = false;
    samples.length = 0;
  }

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return;
    const x = e.clientX - startX;
    const y = e.clientY - startY;
    if (!dragging) {
      if (Math.hypot(x, y) < SLOP) return;
      if (x <= 0 || Math.abs(y) > x) {
        pointerId = null;
        return;
      }
      width = measureWidth();
      dragging = true;
      addEventListener('resize', onResize);
      top = opts.current();
      node.setPointerCapture(e.pointerId);
      if (top) top.style.willChange = 'transform';
      const gesture = ++gestures;
      void opts.reveal().then((el) => {
        // A screen revealed after the finger has lifted belongs to a gesture that has already ended
        if (gesture !== gestures || !dragging) return;
        under = el;
        if (under) {
          under.style.willChange = 'transform, opacity';
          paint();
        }
      });
    }
    e.preventDefault();
    dx = Math.max(0, x);
    samples.push({ x: e.clientX, t: e.timeStamp });
    if (samples.length > 5) samples.shift();
    if (!frame) frame = requestAnimationFrame(paint);
  }

  async function onUp(e: PointerEvent): Promise<void> {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!dragging) return;
    endDrag();
    if (!top) {
      // No screen to move: let the underlay that reveal() may have rendered go
      if (under) under.style.willChange = '';
      under = null;
      opts.cancel();
      return;
    }
    const first = samples[0];
    const last = samples[samples.length - 1];
    const v = first && last && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const p = Math.min(1, dx / width);
    const layer = top;
    const below = under;
    top = under = null;
    if (e.type === 'pointerup' && (p > COMMIT_SHARE || (v > COMMIT_VELOCITY && p > 0.08))) {
      if (opts.commit(p) !== false) return;
    }
    // Spring back, then let the underlay go.
    const duration = prefersReducedMotion() ? 1 : 260;
    const easing = EASE_OUT;
    const back = layer.animate([{ transform: layer.style.transform }, { transform: 'translate3d(0, 0, 0)' }], {
      duration,
      easing
    });
    below?.animate(
      [
        { transform: below.style.transform, opacity: below.style.opacity },
        { transform: 'translate3d(-28%, 0, 0)', opacity: 0.65 }
      ],
      { duration, easing, fill: 'forwards' }
    );
    layer.style.transform = '';
    layer.style.removeProperty('--edge-shade');
    layer.style.willChange = '';
    await back.finished.catch(() => undefined);
    opts.cancel();
  }

  node.addEventListener('pointerdown', onDown, { capture: true });
  node.addEventListener('pointermove', onMove, { passive: false });
  node.addEventListener('pointerup', onUp);
  node.addEventListener('pointercancel', onUp);

  return {
    update(next: EdgeBackOptions) {
      opts = next;
    },
    destroy() {
      node.removeEventListener('pointerdown', onDown, { capture: true });
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onUp);
      removeEventListener('resize', onResize);
      if (frame) cancelAnimationFrame(frame);
    }
  };
}
