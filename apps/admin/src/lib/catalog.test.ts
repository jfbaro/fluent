import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CardRecord } from '@fluent/shared/catalog';
import { clipCount, loadCatalog, searchCards } from './catalog.ts';

const card = (i: string, t: string, m: string): CardRecord => ({ i, t, m, x: '', c: 0, p: 1, r: 1 });

describe('catalog', () => {
  const cards = [card('en-1', 'circle back', 'return to a topic later'), card('en-2', 'touch base', 'make contact')];

  it('finds cards by expression, meaning or exact ID', () => {
    expect(searchCards(cards, 'Circle').map((c) => c.i)).toEqual(['en-1']);
    expect(searchCards(cards, 'contact').map((c) => c.i)).toEqual(['en-2']);
    expect(searchCards(cards, 'en-2').map((c) => c.i)).toEqual(['en-2']);
    expect(searchCards(cards, 'en-')).toEqual([]);
  });

  it('finds published punctuation with either kind of apostrophe', () => {
    const entry = card('en-3', 'one’s own', 'it’s yours');
    expect(searchCards([entry], "one's")).toEqual([entry]);
    expect(searchCards([entry], "it's")).toEqual([entry]);
    expect(searchCards([entry], 'it’s')).toEqual([entry]);
  });

  it('finds every card for an empty search; the list shows them a page at a time', () => {
    expect(searchCards(cards, '  ')).toHaveLength(2);
  });

  it('counts the recorded clips of a card', () => {
    const ref: [string, string, number] = ['u', 's', 1];
    expect(clipCount({ 'en-1': { t: ref, x: ref } }, 'en-1')).toBe(2);
    expect(clipCount({}, 'en-1')).toBe(0);
  });
});

describe('the published catalog', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The answers of a server, by address */
  function server(answers: Record<string, () => Response>): void {
    vi.stubGlobal('fetch', async (url: string) => answers[url]!());
  }

  it('is read from the release the learner page names', async () => {
    const circleBack = card('en-1', 'circle back', 'return to a topic later');
    server({
      '/': () => new Response('<meta name="fluent-release-manifest" content="/m.json" />'),
      '/m.json': () => Response.json({ content: { catalog: '/c.json', audioIndex: '/a.json' } }),
      '/c.json': () => Response.json({ cards: [circleBack], categories: ['Meetings'] }),
      '/a.json': () => Response.json({ clips: {} })
    });
    await expect(loadCatalog()).resolves.toEqual({ cards: [circleBack], categories: ['Meetings'], audio: {} });
  });

  it('says that no release is published yet, and does not take another failure for that', async () => {
    server({ '/': () => new Response('Fluent is being prepared.', { status: 503 }) });
    await expect(loadCatalog()).rejects.toMatchObject({ code: 'NO_RELEASE' });
    server({ '/': () => new Response('', { status: 500 }) });
    await expect(loadCatalog()).rejects.toMatchObject({ status: 500, code: 'HTTP' });
  });
});
