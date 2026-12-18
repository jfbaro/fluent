/**
 * The service worker's waiting downloads (cache-offline-release-spec.md 9.4): one first-in, first-out line for each
 * priority, from P0 (the card on screen) to P4 (Download library), and one entry for each URL.
 *
 * Download library puts about ten thousand recordings in line at once, so every step here takes the same short time
 * however long the line is (decision 0250). The line it replaced was sorted and searched in full each time a download
 * was asked for, started or ended: 235 million steps for a library of 9,696, two seconds of a laptop's processor and
 * more of a phone's, one of them in a single block when the download starts. They ran on the service worker's one
 * thread, which also answers the card on screen. This one takes 13 milliseconds.
 */

export interface Waiting {
  url: string;
  priority: number;
}

/** One priority's line. Taking from the front moves a mark instead of every job behind it. */
class Line<J> {
  private items: (J | undefined)[] = [];
  private head = 0;

  get size(): number {
    return this.items.length - this.head;
  }

  push(job: J): void {
    this.items.push(job);
  }

  shift(): J | undefined {
    if (this.head === this.items.length) return undefined;
    const job = this.items[this.head];
    this.items[this.head++] = undefined;
    if (this.head === this.items.length || this.head > 1024) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return job;
  }

  /** Rare: a job the page now needs sooner, at most a dozen at a time */
  remove(job: J): void {
    const at = this.items.indexOf(job, this.head);
    if (at >= 0) this.items.splice(at, 1);
  }

  drain(): J[] {
    const out = this.items.slice(this.head) as J[];
    this.items = [];
    this.head = 0;
    return out;
  }
}

export class DownloadQueue<J extends Waiting> {
  private readonly lines: Line<J>[];
  private readonly byUrl = new Map<string, J>();

  constructor(priorities: number) {
    this.lines = Array.from({ length: priorities }, () => new Line<J>());
  }

  get size(): number {
    return this.byUrl.size;
  }

  get(url: string): J | undefined {
    return this.byUrl.get(url);
  }

  add(job: J): void {
    this.byUrl.set(job.url, job);
    this.lines[job.priority]!.push(job);
  }

  /** Moves a waiting job to a more urgent line; a job already in a more urgent one stays where it is */
  raise(job: J, priority: number): void {
    if (priority >= job.priority || this.byUrl.get(job.url) !== job) return;
    this.lines[job.priority]!.remove(job);
    job.priority = priority;
    this.lines[priority]!.push(job);
  }

  /** Takes out the most urgent job whose priority may start now */
  take(mayStart: (priority: number) => boolean): J | undefined {
    for (let priority = 0; priority < this.lines.length; priority++) {
      const line = this.lines[priority]!;
      if (line.size === 0 || !mayStart(priority)) continue;
      const job = line.shift()!;
      this.byUrl.delete(job.url);
      return job;
    }
    return undefined;
  }

  /** Takes out every job of one priority, as when Download library is paused */
  drain(priority: number): J[] {
    const jobs = this.lines[priority]!.drain();
    for (const job of jobs) this.byUrl.delete(job.url);
    return jobs;
  }
}
