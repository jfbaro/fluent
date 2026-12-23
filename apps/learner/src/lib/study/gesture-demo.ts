/**
 * The gesture demonstration (decision 0290): on a phone's first card, a hand drawn like the app's icons pulls the card
 * toward each of the four swipes in the learner's own layout, on its front, so the card names what that swipe does
 * before it has been turned (decision 0541), then taps it so it turns and taps it back to its front. It plays once on
 * a phone, never acts, and Show the gestures plays it again.
 *
 * This module is the script and its motion, as keyframes: what happens in which order, and how the hand, the card and
 * the card's label move together. GestureDemo.svelte plays it. Every step moves only `transform` and `opacity`, and the
 * hand, the card and the label of one step share one duration, so they stay together on the compositor.
 */
import { exitOf, type Action, type Exit, type SwipeLayout } from './gestures.ts';
import { slid } from './card-turn.ts';
import { DUR_FAST_MS, DUR_MS, DUR_SLOW_MS, EASE_IN, EASE_OUT, EASE_SPRING } from '../motion.ts';
import { COMMIT_SHARE, risen } from './swipe.ts';

/** One step of the demonstration: the hand taps the card so it turns, or pulls it toward a swipe and lets it go */
export type DemoStep = { kind: 'turn' } | { kind: 'swipe'; way: Exit };

/** The order the demonstration shows the actions in: how it went, then the two that end a card's reviews for a while */
const ORDER: readonly Action[] = ['knew', 'missed', 'known', 'hide'];

/**
 * What the demonstration shows, in order: the swipe of each action in the learner's layout, on the card's front, where
 * a learner can already rate it, then a tap that turns the card to its back and a tap that turns it back to its front.
 * Up and down belong to scrolling while the text needs more room than the card has (decision 0059), so then only the
 * sideways swipes are shown (decision 0176).
 */
export function demoSteps(layout: SwipeLayout, verticalAllowed: boolean): DemoStep[] {
  const swipes = ORDER.map((action) => exitOf(layout, action))
    .filter((way) => verticalAllowed || way === 'left' || way === 'right')
    .map((way): DemoStep => ({ kind: 'swipe', way }));
  return [...swipes, { kind: 'turn' }, { kind: 'turn' }];
}

/**
 * Whether this phone still has the demonstration to see: it has never played here, and nothing has been studied yet,
 * so a learner who studied before it existed, or on another account here, is never shown what they already do
 */
export function demoDue(shown: boolean, cardsStudied: number): boolean {
  return !shown && cardsStudied === 0;
}

/**
 * How long the hand takes to pull the card toward a swipe, in ms: slower than a finger, so the eye follows it. Made of
 * the motion tokens, as every duration in the app is.
 */
const PULL_MS = DUR_SLOW_MS + DUR_MS;
/** How long the hand holds still at a step's turning point, and before the first step, in ms: long enough to read */
export const DEMO_HOLD_MS = DUR_SLOW_MS + DUR_FAST_MS;

/** How much the hand gives under a press, as a finger does */
const PRESSED = 0.92;
/** The press shows where the finger touches as a ring that grows from this size */
const RING_FROM = 0.6;
/** and grows past its size as the finger lifts */
const RING_LIFT = 1.3;
/** How far the hand rises as it arrives and sinks as it leaves, in px */
const ARRIVE_PX = 24;
/** The share of the distance that acts a swipe the hand pulls the card: close enough for its name, never past it */
const PULL_SHARE = 0.9;

/** Where the card and the hand are pulled to, from rest, in px: x and y */
export interface Pull {
  card: string;
  hand: [number, number];
}

/** How far the hand pulls the card toward `way`: as a finger would, slowing toward the top of the screen going up */
export function pullFor(way: Exit, width: number, headroom: number): Pull {
  const travel = PULL_SHARE * COMMIT_SHARE * width;
  const along = way === 'left' ? -travel : way === 'right' ? travel : way === 'up' ? risen(-travel, headroom) : travel;
  const reach = width / 2;
  const sideways = way === 'left' || way === 'right';
  return { card: slid(way, along, reach), hand: sideways ? [along, 0] : [0, along] };
}

/** Keyframes and timing for each part of the hand and card, all with the same duration so they move together */
export interface StepMotion {
  duration: number;
  /** The hand and its ring, moved across the screen */
  hand: Keyframe[];
  /** The drawn hand, pressing and lifting */
  press: Keyframe[];
  /** The ring where the finger touches */
  ring: Keyframe[];
  /** The card, pulled and sprung back; none with Reduce Motion */
  card: Keyframe[] | null;
  /** The card's label naming what the swipe does */
  label: Keyframe[];
}

const at = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`;
const REST = at(0, 0);

/**
 * A swipe: the finger presses, pulls the card toward `way` so the card names what that swipe does, holds a moment,
 * lifts so the card springs back as a short drag does, and glides back to the middle with it. With Reduce Motion nothing travels:
 * the touch shows and the name fades in and out where it is.
 */
export function swipeMotion(pull: Pull, still: boolean): StepMotion {
  const press = DUR_FAST_MS;
  const pulled = press + PULL_MS;
  const lifted = pulled + DEMO_HOLD_MS;
  const back = lifted + DUR_SLOW_MS;
  // The hand lifts, then glides back to the middle as the card springs back to rest
  const glide = lifted + DUR_FAST_MS;
  const duration = glide + DUR_SLOW_MS;
  const o = (ms: number) => ms / duration;
  const [x, y] = still ? [0, 0] : pull.hand;
  const scale = still ? 1 : PRESSED;
  return {
    duration,
    hand: [
      { offset: 0, transform: REST },
      { offset: o(press), transform: REST, easing: EASE_OUT },
      { offset: o(pulled), transform: at(x, y) },
      { offset: o(glide), transform: at(x, y), easing: EASE_OUT },
      { offset: 1, transform: REST }
    ],
    press: [
      { offset: 0, transform: 'scale(1)', easing: EASE_OUT },
      { offset: o(press), transform: `scale(${scale})` },
      { offset: o(lifted), transform: `scale(${scale})`, easing: EASE_OUT },
      { offset: o(lifted + DUR_FAST_MS), transform: 'scale(1)' },
      { offset: 1, transform: 'scale(1)' }
    ],
    ring: [
      { offset: 0, opacity: 0, transform: `scale(${still ? 1 : RING_FROM})`, easing: EASE_OUT },
      { offset: o(press), opacity: 1, transform: 'scale(1)' },
      { offset: o(lifted), opacity: 1, transform: 'scale(1)', easing: EASE_OUT },
      { offset: o(lifted + DUR_FAST_MS), opacity: 0, transform: `scale(${still ? 1 : RING_LIFT})` },
      { offset: 1, opacity: 0, transform: `scale(${still ? 1 : RING_LIFT})` }
    ],
    card: still
      ? null
      : [
          { offset: 0, transform: slid('right', 0, 1) },
          { offset: o(press), transform: slid('right', 0, 1), easing: EASE_OUT },
          { offset: o(pulled), transform: pull.card },
          { offset: o(lifted), transform: pull.card, easing: EASE_SPRING },
          { offset: o(back), transform: slid('right', 0, 1) },
          { offset: 1, transform: slid('right', 0, 1) }
        ],
    label: [
      { offset: 0, opacity: 0 },
      { offset: o(press), opacity: 0, easing: EASE_OUT },
      { offset: o(pulled), opacity: 1 },
      { offset: o(lifted), opacity: 1, easing: EASE_OUT },
      { offset: o(lifted + DUR_FAST_MS), opacity: 0 },
      { offset: 1, opacity: 0 }
    ]
  };
}

/** One half of a tap: the drawn hand and the ring where it touches */
export interface TapHalf {
  duration: number;
  press: Keyframe[];
  ring: Keyframe[];
}

/** A tap, in two halves around the card's turn: the finger presses, then lifts as the card turns under it */
export function tapMotion(still: boolean): { down: TapHalf; up: TapHalf } {
  const pressed = `scale(${still ? 1 : PRESSED})`;
  const duration = DUR_FAST_MS;
  return {
    down: {
      duration,
      press: [{ transform: 'scale(1)', easing: EASE_OUT }, { transform: pressed }],
      ring: [
        { opacity: 0, transform: `scale(${still ? 1 : RING_FROM})`, easing: EASE_OUT },
        { opacity: 1, transform: 'scale(1)' }
      ]
    },
    up: {
      duration,
      press: [{ transform: pressed, easing: EASE_OUT }, { transform: 'scale(1)' }],
      ring: [
        { opacity: 1, transform: 'scale(1)', easing: EASE_OUT },
        { opacity: 0, transform: `scale(${still ? 1 : RING_LIFT})` }
      ]
    }
  };
}

/** The hand arriving over the middle of the card, rising a little as it fades in, and leaving the same way down */
export function handFade(
  direction: 'in' | 'out',
  still: boolean
): { keyframes: Keyframe[]; options: KeyframeAnimationOptions } {
  const low = at(0, still ? 0 : ARRIVE_PX / (direction === 'in' ? 1 : 2));
  const keyframes =
    direction === 'in'
      ? [
          { opacity: 0, transform: low },
          { opacity: 1, transform: REST }
        ]
      : [
          { opacity: 1, transform: REST },
          { opacity: 0, transform: low }
        ];
  return {
    keyframes,
    options: { duration: DUR_SLOW_MS, easing: direction === 'in' ? EASE_OUT : EASE_IN, fill: 'both' }
  };
}
