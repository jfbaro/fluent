/**
 * Listen's recordings on this phone (decisions 0051 and 0071): the published indexes of the interface and Meaning
 * languages, and the decoded samples of the recordings that the blocks around the playing one need. Files come through
 * the service worker, which keeps them; each is checked against its SHA-256 here too. Only what those blocks need
 * stays decoded, so memory does not grow with the playlist; the rest is only downloaded ahead, a few files at a time.
 */
import type { ClipRef, ListenIndexShard } from '@fluent/shared/catalog';
import type { ListenLocale } from '@fluent/shared/release';
import { clip, currentRelease } from '../study/content.ts';
import { spokenCues } from './listen-script.ts';
import { decode, fetchVerified, ListenProblem, type Samples } from './listen-media.ts';

export interface CardClips {
  term: ClipRef;
  meaning: ClipRef;
  example: ClipRef;
}

/** Recordings decoded at once, and files downloaded ahead at once (the service worker runs three) */
const DECODING = 4;
const AHEAD = 2;

export class Recordings {
  private shards = new Map<ListenLocale, Promise<ListenIndexShard>>();
  private narration: ListenIndexShard | null = null;
  private meanings: ListenIndexShard | null = null;
  private languages: { ui: ListenLocale; meaning: ListenLocale } | null = null;
  private decoded = new Map<string, Samples>();
  private decoding = new Map<string, { p: Promise<Samples>; signal: AbortSignal }>();

  /** A language's index, verified against the release; ListenProblem('missing') when that language has none yet */
  private shard(locale: ListenLocale): Promise<ListenIndexShard> {
    let p = this.shards.get(locale);
    if (!p) {
      const manifest = currentRelease()?.manifest;
      const url = manifest?.content.listen?.locales[locale];
      const entry = manifest?.assets.find((a) => a.url === url);
      if (!url || !entry) return Promise.reject(new ListenProblem('missing', locale));
      p = fetchVerified(url, entry.sha256).then(
        (bytes) => JSON.parse(new TextDecoder().decode(bytes)) as ListenIndexShard
      );
      p.catch(() => {
        if (this.shards.get(locale) === p) this.shards.delete(locale);
      });
      this.shards.set(locale, p);
    }
    return p;
  }

  /** A tab tap may read ahead, but only the screen that opens may select the player's languages. */
  indexes(ui: ListenLocale, meaning: ListenLocale) {
    return Promise.all([this.shard(ui), meaning === 'en' ? null : this.shard(meaning)]);
  }

  /** Reads the indexes of both languages. Another language than before: nothing decoded before applies. */
  async open(ui: ListenLocale, meaning: ListenLocale): Promise<void> {
    const [narration, meanings] = await this.indexes(ui, meaning);
    if (this.languages?.ui !== ui || this.languages?.meaning !== meaning) {
      this.decoded.clear();
      this.decoding.clear();
      this.languages = { ui, meaning };
    }
    this.narration = narration;
    this.meanings = meanings;
  }

  /** Whether both languages' indexes are here (since `open`, until `clear`) */
  get opened(): boolean {
    return !!this.languages;
  }

  /** The three recordings of a card in these languages, or null when one is not published */
  clipsOf(id: string): CardClips | null {
    const term = clip(id, 'term');
    const example = clip(id, 'example');
    const meaning = this.meanings ? (this.meanings.meanings[id] ?? null) : clip(id, 'meaning');
    return term && example && meaning ? { term, meaning, example } : null;
  }

  /** The recording of a narration line, when the interface language has one */
  cue(id: string): ClipRef | undefined {
    return this.narration?.prompts[id];
  }

  has = (cue: string): boolean => !!this.cue(cue);

  /** Decoded samples of a recording that `prepare` has made ready */
  samples(url: string): Samples {
    const s = this.decoded.get(url);
    if (!s) throw new Error(`listen: ${url} is not prepared`);
    return s;
  }

  isReady(url: string): boolean {
    return this.decoded.has(url);
  }

  /** Fetches, checks and decodes these recordings, a few at a time; those already decoded cost nothing */
  async prepare(refs: readonly ClipRef[], signal: AbortSignal): Promise<void> {
    const queue = [...new Map(refs.map((r) => [r[0], r])).values()].filter((r) => !this.decoded.has(r[0]));
    const work = async () => {
      for (let ref = queue.shift(); ref; ref = queue.shift()) await this.decodeOne(ref, signal);
    };
    await Promise.all(Array.from({ length: Math.min(DECODING, queue.length) }, work));
  }

  private decodeOne([url, sha]: ClipRef, signal: AbortSignal): Promise<Samples> {
    const running = this.decoding.get(url);
    // A decode another start began and then cancelled is not shared: it ends with that start.
    if (running && !running.signal.aborted) return running.p;
    const p = fetchVerified(url, sha, signal).then(decode);
    const entry = { p, signal };
    this.decoding.set(url, entry);
    p.then(
      (s) => {
        // Kept only while it is still wanted: a language change may have cleared it meanwhile.
        if (this.decoding.get(url) === entry) this.decoded.set(url, s);
      },
      () => undefined
    ).finally(() => {
      if (this.decoding.get(url) === entry) this.decoding.delete(url);
    });
    return p;
  }

  /** Every narration line of the interface language, as one set, in digest order: the requests never reveal a list */
  narrationRefs(): ClipRef[] {
    const prompts = this.narration?.prompts ?? {};
    return spokenCues()
      .filter((cue) => cue in prompts)
      .map((cue) => prompts[cue]!)
      .sort((a, b) => (a[1] < b[1] ? -1 : 1));
  }

  /**
   * Downloads files into the phone's store without decoding them, two at a time, so a later block finds them there
   * with no connection. A file that cannot be fetched now is left for later. True when every file was fetched.
   */
  async download(refs: readonly ClipRef[], signal: AbortSignal): Promise<boolean> {
    const queue = refs.filter((r) => !this.decoded.has(r[0]));
    let all = true;
    const work = async () => {
      for (let ref = queue.shift(); ref && !signal.aborted; ref = queue.shift()) {
        try {
          const res = await fetch(ref[0], { credentials: 'same-origin', signal });
          // The service worker has checked and kept the file before it answers.
          await res.body?.cancel();
          if (!res.ok) all = false;
        } catch {
          /* offline or cancelled: the block that needs it fetches it again */
          all = false;
        }
      }
    };
    await Promise.all(Array.from({ length: AHEAD }, work));
    return all && !signal.aborted;
  }

  /** Lets go of decoded recordings that no block around the playing one needs */
  keep(urls: ReadonlySet<string>): void {
    for (const url of this.decoded.keys()) if (!urls.has(url)) this.decoded.delete(url);
  }

  clear(): void {
    this.decoded.clear();
    this.decoding.clear();
    this.shards.clear();
    this.narration = null;
    this.meanings = null;
    this.languages = null;
  }
}
