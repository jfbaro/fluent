/**
 * Pronunciation playback. Recorded clips (decision 0046, verified by hash and cached by the service worker)
 * are always preferred. Until a clip is published for a card, the device's built-in English voice is
 * used so every play button works offline (docs/decisions/0006). Pitch is preserved at 0.75x and 0.5x.
 */
import type { ClipSlot } from '@fluent/shared/catalog';
import { card, clip } from './study/content.ts';
import { speechFault } from './usage/faults.ts';
import { settings } from './settings.svelte.ts';
import { usage } from './usage/usage.ts';
import { unlockAudio } from './listen/wav.ts';

/**
 * UK recordings are parked (decision 0010). Until they are published, Pronunciation offers no accent choice and US
 * plays (decision 0105); a UK choice saved before then stays saved. Set to true when UK clips are published.
 */
export const UK_RECORDINGS = false;

/** Slower playback keeps the voice's pitch, in every browser (Safari still reads the prefixed name) */
export function keepPitch(el: HTMLAudioElement): void {
  el.preservesPitch = true;
  (el as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
}

class Player {
  /** `${cardId}:${slot}` while that clip is audible */
  playing = $state<string | null>(null);
  private el: HTMLAudioElement | null = null;
  private voice: SpeechSynthesisVoice | null = null;
  /** A tap or a key press has let this player make sound on its own */
  private unlocked = false;

  constructor() {
    if ('speechSynthesis' in window) {
      const pick = () => {
        const voices = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('en-US'));
        this.voice =
          voices.find((v) => v.localService && /enhanced|premium|natural/i.test(v.name)) ??
          voices.find((v) => v.localService) ??
          voices[0] ??
          null;
      };
      pick();
      speechSynthesis.addEventListener?.('voiceschanged', pick);
    }
  }

  available(id: string, slot: ClipSlot, meaningLanguage = settings.prefs.explanations): boolean {
    // Meaning audio is English; it is offered only when the meaning is shown in English.
    if (slot === 'meaning' && meaningLanguage !== 'en') return false;
    if (clip(id, slot)) return true;
    return 'speechSynthesis' in window;
  }

  /** Accent label shown beside the expression player. UK recordings are parked, so US is used. */
  accentLabel(): string {
    return 'US';
  }

  stop(): void {
    if (this.el) {
      this.el.pause();
      this.el.removeAttribute('src');
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.playing = null;
  }

  /**
   * Call synchronously from a tap or a key press, before auto-play is needed: a phone (iOS Safari above all) plays
   * sound that no tap started only on an audio element that has already played inside one. Once is enough.
   */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    // Playing already means a tap started it
    if (this.playing) return;
    this.el ??= new Audio();
    unlockAudio(this.el);
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  }

  /**
   * Plays a clip that no tap asked for (Settings › Pronunciation › Play automatically). Never stops the same clip
   * already playing, and a phone that refuses sound before the learner's first tap is not a failed play.
   */
  autoPlay(id: string, slot: ClipSlot): void {
    if (this.playing === `${id}:${slot}` || !this.available(id, slot)) return;
    void this.play(id, slot, true);
  }

  async play(id: string, slot: ClipSlot, auto = false): Promise<void> {
    const key = `${id}:${slot}`;
    const wasPlaying = this.playing === key;
    this.stop();
    if (wasPlaying) return;
    const ref = clip(id, slot);
    const tapped = performance.now();
    const heard = (source: 'recorded' | 'voice') => {
      usage.timing('audioStartMs', performance.now() - tapped);
      usage.count(`audio.${source}`);
      usage.count(`audio.${slot}`);
      if (auto) usage.count('audio.auto');
    };
    if (ref) return this.playRecording(ref[0], key, () => heard('recorded'), auto);
    const c = card(id);
    const text = c && (slot === 'term' ? c.t : slot === 'meaning' ? c.m : c.x);
    if (text) this.speak(text, key, heard, auto);
  }

  /**
   * Plays a recording that ships with the app: the card on the welcome screen, before anyone has signed in and the
   * catalog's recordings can be read (decision 0092). Tapped again while it plays, it stops.
   */
  playShipped(src: string, key: string): void {
    const wasPlaying = this.playing === key;
    this.stop();
    if (!wasPlaying) void this.playRecording(src, key, () => undefined);
  }

  private async playRecording(src: string, key: string, heard: () => void, auto = false): Promise<void> {
    this.el ??= new Audio();
    const el = this.el;
    // A recording a tap started has let this element play on its own from now on
    if (!auto) this.unlocked = true;
    el.preload = 'auto';
    el.src = src;
    el.playbackRate = settings.prefs.speed;
    keepPitch(el);
    el.onended = el.onerror = () => {
      if (this.playing === key) this.playing = null;
    };
    el.onplaying = () => {
      el.onplaying = null;
      heard();
    };
    this.playing = key;
    try {
      await el.play();
    } catch (err) {
      el.onplaying = null;
      if (this.playing === key) this.playing = null;
      // A newer tap interrupting this one is not a failure, nor a phone refusing sound before the first tap.
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' && auto) usage.count('audio.autoRefused');
      else if (name !== 'AbortError') usage.fault('audio', err, 'recorded');
    }
  }

  private speak(text: string, key: string, heard: (source: 'voice') => void, auto = false): void {
    if (!('speechSynthesis' in window)) return;
    const rate = settings.prefs.speed;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    if (this.voice) u.voice = this.voice;
    u.rate = rate === 1 ? 0.95 : rate === 0.75 ? 0.72 : 0.52;
    u.onend = () => {
      if (this.playing === key) this.playing = null;
    };
    u.onerror = (e) => {
      if (this.playing === key) this.playing = null;
      if (e.error === 'not-allowed' && auto) usage.count('audio.autoRefused');
      else if (e.error !== 'interrupted' && e.error !== 'canceled') usage.fault('audio', speechFault(e.error), 'voice');
    };
    u.onstart = () => heard('voice');
    this.playing = key;
    speechSynthesis.speak(u);
  }
}

export const player = new Player();

/**
 * A phone plays sound that no tap started only once a tap has played some (iOS Safari above all). With Play
 * automatically on, the first tap anywhere in the app lets it, so the first card's expression can play as it arrives
 * even when the learner came to Study through its tab or after switching the option on (decision 0129, R137).
 */
export function allowSoundOnTap(): void {
  if (settings.prefs.autoPlayExpression || settings.prefs.autoPlayMeaning) player.unlock();
}
