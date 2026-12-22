/**
 * Which recordings really play during a journey, and WebKit's harmless read past the end of one (0258). It stands apart
 * from listen.ts so that the fixtures of every browser test can use it without anything of the app.
 */
import type { Page } from '@playwright/test';

/** While the selected file loads, currentSrc can still name the previous one. */
export function playingSelection(): string {
  const audio = (window as unknown as { fluentAudio?: HTMLMediaElement }).fluentAudio;
  return audio && audio.currentSrc === audio.src && !audio.paused && !audio.error && audio.currentTime > 0
    ? audio.currentSrc
    : '';
}

/**
 * The recordings that really play during a journey, noted as they play, so a visit that moves on or reloads keeps what
 * it proved (0258, R491). Call it before the page loads.
 */
export async function notePlayed(page: Page): Promise<ReadonlySet<string>> {
  const played = new Set<string>();
  await page.exposeFunction('fluentPlayed', (url: string) => void played.add(url));
  await page.addInitScript(() => {
    const { play } = HTMLMediaElement.prototype;
    const watched = new WeakSet<HTMLMediaElement>();
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!watched.has(this)) {
        watched.add(this);
        // The same facts as playingSelection: the selected address is the one on the clock, with no error
        this.addEventListener('timeupdate', () => {
          if (this.currentSrc === this.src && !this.paused && !this.error && this.currentTime > 0)
            (window as unknown as { fluentPlayed: (url: string) => void }).fluentPlayed(this.currentSrc);
        });
      }
      return play.call(this);
    };
  });
  return played;
}

/**
 * WebKit can ask for the first byte past a WAV. Only account for that probe, once for each recording, if the same file
 * plays (0258): now, or earlier in the journey when `played` noted it. A journey that moves on before the sound proves
 * the file another way: WebKit was given it up to its last byte.
 */
export function watchWavEnd(page: Page, browser: string, played: ReadonlySet<string> = new Set()) {
  const accounted = new Set<string>();
  const lengths = new Map<string, number>();
  const probes = new Set<string>();
  const readToEnd = new Set<string>();
  if (browser === 'webkit') {
    page.on('response', (res) => {
      if (!res.url().startsWith('blob:')) return;
      const headers = res.headers();
      const [, last, size] = headers['content-range']?.match(/^bytes \d+-(\d+)\/(\d+)$/) ?? [];
      if (res.status() === 206 && size && Number(size) === Number(last) + 1) readToEnd.add(res.url());
      if (res.status() !== 200) return;
      const bytes = Number(headers['content-length']);
      if (headers['content-type'] === 'audio/wav' && Number.isSafeInteger(bytes) && bytes > 0)
        lengths.set(res.url(), bytes);
    });
    page.on('requestfailed', (req) => {
      const bytes = lengths.get(req.url());
      if (bytes && req.headers().range === `bytes=${bytes}-`) probes.add(req.url());
    });
  }
  return async (errors: string[]) => {
    if (!errors.length || accounted.size === probes.size) return;
    const playing = await page.evaluate(playingSelection);
    for (const url of new Set([playing, ...played, ...readToEnd])) {
      if (!probes.has(url) || accounted.has(url)) continue;
      const index = errors.indexOf(`Failed to load resource (${url})`);
      if (index === -1) continue;
      errors.splice(index, 1);
      accounted.add(url);
    }
  };
}
