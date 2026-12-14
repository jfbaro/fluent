/**
 * The front of the guided first card, its tip included, fitted to the card (R94, decision 0079).
 *
 * The first tip stands under the expression and its sound, as mockup 30 draws it. On a short phone, or under a long
 * expression, the three no longer fit above the buttons, and the tip's foot ("1 of 3", Skip tips) would open cut off.
 * While the tip shows, the front gives up room in this order, each step only as far as needed:
 *
 * 1. the room above the expression, down to MIN_TOP_PX;
 * 2. the expression's size, down to MIN_SCALE;
 * 3. the sound row, and the expression's size again.
 *
 * When even that is not enough (the smallest phones, very large text), the expression and its sound keep their room,
 * the expression shrinks only as far as it must to be whole, and the tip scrolls with the text, clear of the fade.
 *
 * Measuring happens when the head appears, when its card changes, when the card's size changes (rotation, text size,
 * Safari's bars) and when a font finishes loading. Nothing it changes resizes the card; putting the sound row away
 * starts one more round, which ends the same way, so it never keeps starting itself.
 *
 * The first measure runs as the head appears, before the frame is drawn, and not on the size observer's first report:
 * Safari can send that report frames later, and the card would open cut off, then jump (R103). The screen is told
 * each time, so its reading area knows at once whether it still scrolls.
 */
import { largestFit, refit } from '@fluent/shared/fit-text';

/** Least room kept above the expression while the tip needs it */
const MIN_TOP_PX = 16;
/** Smallest the expression gets to make room for the tip, as a share of its size */
const MIN_SCALE = 0.5;
/** The fade at the foot of a reading area that scrolls (Study.svelte, .reading.scrolls) */
const FADE_PX = 22;

export interface FrontFitOptions {
  /** The first tip shows on this front */
  active: boolean;
  /** The card shown; a new one is measured again */
  cardId: string;
  /** Called after each measure, once the front has its final size */
  fitted?: () => void;
}

function fit(head: HTMLElement, active: boolean): void {
  const reading = head.closest<HTMLElement>('.reading');
  const hero = head.querySelector<HTMLElement>('.hero');
  const sound = head.querySelector<HTMLElement>('.player')?.style;
  const room = head.style;
  room.removeProperty('padding-top');
  room.removeProperty('padding-bottom');
  room.removeProperty('--title-scale');
  sound?.removeProperty('display');
  if (hero) refit(hero);
  if (!active || !reading || !hero) return;

  const fits = () => reading.scrollHeight <= reading.clientHeight;
  const scaled = (scale: number) => {
    room.setProperty('--title-scale', String(scale));
    return fits();
  };
  // A front that fits does not scroll, so it keeps no room below for the fade
  room.paddingBottom = '0';
  if (fits()) return;
  const over = reading.scrollHeight - reading.clientHeight;
  room.paddingTop = `${Math.max(MIN_TOP_PX, parseFloat(getComputedStyle(head).paddingTop) - over)}px`;
  if (fits()) return;
  for (const withSound of [true, false]) {
    // The sound row gives its room last: the tip asks the learner to remember, not to listen
    if (sound) sound.display = withSound ? '' : 'none';
    const scale = largestFit(MIN_SCALE, 0.99, scaled);
    if (scale !== null) {
      scaled(scale);
      return;
    }
  }
  // Not even then: the tip scrolls with the text, clear of the fade (R91), and the expression is whole above the fade
  sound?.removeProperty('display');
  room.removeProperty('padding-bottom');
  const whole = (scale: number) => {
    room.setProperty('--title-scale', String(scale));
    return hero.offsetTop + hero.offsetHeight <= reading.offsetTop + reading.clientHeight - FADE_PX;
  };
  const scale = whole(1) ? 1 : (largestFit(MIN_SCALE, 0.99, whole) ?? MIN_SCALE);
  if (scale === 1) room.removeProperty('--title-scale');
  else whole(scale);
}

/** Svelte action on the front's head: `<div class="head" use:fitFront={{ active: tipStep === 1, cardId }}>` */
export function fitFront(head: HTMLElement, options: FrontFitOptions) {
  let current = options;
  const run = () => {
    fit(head, current.active);
    current.fitted?.();
  };
  const card = head.closest<HTMLElement>('article.card');
  // The card's size depends on the screen, not on what is inside it; the sound row appears once its recording is known
  const observer = new ResizeObserver(run);
  if (card) observer.observe(card);
  const player = head.querySelector<HTMLElement>('.player');
  if (player) observer.observe(player);
  document.fonts?.addEventListener('loadingdone', run);
  // As the head appears, once the rest of the card is written, before the frame is drawn (R103)
  queueMicrotask(run);
  return {
    update(next: FrontFitOptions) {
      current = next;
      // The new card is written to the page in the same update; measure once it is there, before the frame is drawn
      queueMicrotask(run);
    },
    destroy() {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', run);
    }
  };
}
