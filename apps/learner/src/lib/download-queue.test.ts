import { describe, expect, it } from 'vitest';
import { DownloadQueue } from './download-queue.ts';

const job = (url: string, priority: number) => ({ url, priority });
const any = () => true;

describe('the service worker’s waiting downloads (decision 0250)', () => {
  it('starts the most urgent first, and in arrival order within a priority', () => {
    const queue = new DownloadQueue<{ url: string; priority: number }>(5);
    for (const [url, p] of [
      ['/a', 4],
      ['/b', 2],
      ['/c', 0],
      ['/d', 2],
      ['/e', 4]
    ] as const)
      queue.add(job(url, p));
    const order: string[] = [];
    for (let next = queue.take(any); next; next = queue.take(any)) order.push(next.url);
    expect(order).toEqual(['/c', '/b', '/d', '/a', '/e']);
    expect(queue.size).toBe(0);
  });

  it('leaves a priority waiting while it may not start, and takes the next one that may', () => {
    const queue = new DownloadQueue<{ url: string; priority: number }>(5);
    queue.add(job('/library', 4));
    queue.add(job('/card', 0));
    expect(queue.take((p) => p === 4)?.url).toBe('/library');
    expect(queue.take((p) => p === 4)).toBeUndefined();
    expect(queue.get('/card')?.url).toBe('/card');
  });

  it('moves a waiting download the card on screen now needs ahead of the library, never behind', () => {
    const queue = new DownloadQueue<{ url: string; priority: number }>(5);
    const clip = job('/clip', 4);
    queue.add(job('/other', 4));
    queue.add(clip);
    queue.add(job('/next', 1));
    queue.raise(clip, 0);
    queue.raise(clip, 3);
    expect(clip.priority).toBe(0);
    expect([queue.take(any)!.url, queue.take(any)!.url, queue.take(any)!.url]).toEqual(['/clip', '/next', '/other']);
  });

  it('pausing the library takes out its jobs and leaves the rest', () => {
    const queue = new DownloadQueue<{ url: string; priority: number }>(5);
    queue.add(job('/a', 4));
    queue.add(job('/b', 4));
    queue.add(job('/card', 0));
    expect(queue.take((p) => p === 4)!.url).toBe('/a');
    expect(queue.drain(4).map((j) => j.url)).toEqual(['/b']);
    expect(queue.get('/b')).toBeUndefined();
    expect(queue.size).toBe(1);
  });

  it('takes a library of ten thousand through in a few milliseconds', () => {
    const queue = new DownloadQueue<{ url: string; priority: number }>(5);
    const started = performance.now();
    for (let i = 0; i < 10_000; i++) queue.add(job(`/audio/${i}.mp3`, 4));
    for (let i = 0; i < 12; i++) queue.raise(queue.get(`/audio/${9_000 + i}.mp3`)!, 0);
    let taken = 0;
    while (queue.take(any)) taken++;
    expect(taken).toBe(10_000);
    expect(performance.now() - started).toBeLessThan(200);
  });
});
