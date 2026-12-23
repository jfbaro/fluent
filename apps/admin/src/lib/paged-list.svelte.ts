/**
 * A list the server answers a page at a time (decision 0401), for what is chosen on screen. It has nothing to show
 * until that choice is answered, and a later answer never shows an older ask (R504, R580).
 */
import { ApiFailure } from './api.ts';
import type { Fail } from './session.svelte.ts';

export interface ListPage<Row> {
  rows: Row[];
  /** Where the next page starts, or nothing after the last one */
  next: string | null;
  /** How many there are in all, where the server counts them */
  total: number | null;
}

/** Reads the page after `before`; `wanted` says whether the screen still asks for it, for a read in several steps */
type ReadPage<Row> = (before: string | undefined, wanted: () => boolean) => Promise<ListPage<Row>>;

export class PagedList<Row> {
  rows = $state<Row[]>([]);
  next = $state<string | null>(null);
  total = $state<number | null>(null);
  results = $state<'pending' | 'ready' | 'failed'>('pending');
  /** The next page is on its way */
  paging = $state(false);
  #asked = 0;
  readonly #read: ReadPage<Row>;
  readonly #fail: Fail;

  /** `fail` is the section's own, from `sectionFail()` */
  constructor(read: ReadPage<Row>, fail: Fail) {
    this.#read = read;
    this.#fail = fail;
  }

  /** Another choice on screen: nothing read so far answers it, and nothing still on its way will */
  clear(): void {
    this.#asked++;
    this.results = 'pending';
    this.paging = false;
  }

  /**
   * Reads the first page. The rows on screen stay until it arrives, as after a decision on one of them. True when its
   * answer is now on screen. `reload` is what the error's Reload button does.
   */
  async load(reload: () => unknown = () => this.load()): Promise<boolean> {
    const ask = ++this.#asked;
    this.paging = false;
    if (this.results === 'failed') this.results = 'pending';
    try {
      const page = await this.#read(undefined, () => ask === this.#asked);
      if (ask !== this.#asked) return false;
      ({ rows: this.rows, next: this.next, total: this.total } = page);
      this.results = 'ready';
      return true;
    } catch (err) {
      if (ask === this.#asked && this.results === 'pending') this.results = 'failed';
      this.#failed(err, ask, reload);
      return false;
    }
  }

  /** Shows a first page that came with another answer */
  start(rows: Row[], next: string | null): void {
    this.clear();
    this.rows = rows;
    this.next = next;
    this.results = 'ready';
  }

  /** Adds the next page under the rows on screen */
  async more(): Promise<void> {
    if (this.results !== 'ready' || !this.next || this.paging) return;
    this.paging = true;
    const ask = this.#asked;
    try {
      const page = await this.#read(this.next, () => ask === this.#asked);
      if (ask !== this.#asked) return;
      this.rows = [...this.rows, ...page.rows];
      this.next = page.next;
    } catch (err) {
      this.#failed(err, ask, () => this.more());
    } finally {
      if (ask === this.#asked) this.paging = false;
    }
  }

  /** An ask no longer on screen has nothing to say about it, but a session the server refused still ends */
  #failed(err: unknown, ask: number, reload: () => unknown): void {
    if (ask === this.#asked) this.#fail(err, reload);
    else if (err instanceof ApiFailure && (err.status === 401 || err.code === 'ADMIN_NEEDS_GOOGLE')) this.#fail(err);
  }
}
