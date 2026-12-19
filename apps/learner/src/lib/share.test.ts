import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShareTarget } from './share.ts';

const counted: string[] = [];
vi.mock('./usage/usage.ts', () => ({ usage: { count: (name: string) => counted.push(name) } }));
vi.mock('./i18n/i18n.svelte.ts', () => ({
  t: (key: string, params?: Record<string, string>) => (params ? `${key} ${JSON.stringify(params)}` : key)
}));
const { fluentAddress, sendLink, shareFluent } = await import('./share.ts');

const DATA = { title: 'Fluent', text: 'I think you’d like it.', url: 'https://fluent.example/' };

function abort(): Error {
  return Object.assign(new Error('Share canceled'), { name: 'AbortError' });
}

function target(over: Partial<ShareTarget> = {}): ShareTarget & { copied: string[] } {
  const copied: string[] = [];
  return { copied, clipboard: { writeText: async (text: string) => void copied.push(text) }, ...over };
}

describe('sending the link', () => {
  it('opens the share sheet with the line and the address', async () => {
    const share = vi.fn(async () => undefined);
    const phone = target({ share });
    expect(await sendLink(DATA, phone)).toBe('sent');
    expect(share).toHaveBeenCalledWith(DATA);
    expect(phone.copied).toEqual([]);
  });

  it('copies nothing when the learner closes the share sheet', async () => {
    const phone = target({ share: async () => Promise.reject(abort()) });
    expect(await sendLink(DATA, phone)).toBe('cancelled');
    expect(phone.copied).toEqual([]);
  });

  it('copies the address where the phone has no share sheet', async () => {
    const phone = target();
    expect(await sendLink(DATA, phone)).toBe('copied');
    expect(phone.copied).toEqual(['https://fluent.example/']);
  });

  it('copies the address when the share sheet refuses or cannot take a link', async () => {
    const refused = target({ share: async () => Promise.reject(new DOMException('no tap', 'NotAllowedError')) });
    expect(await sendLink(DATA, refused)).toBe('copied');
    const share = vi.fn(async () => undefined);
    const cannot = target({ share, canShare: () => false });
    expect(await sendLink(DATA, cannot)).toBe('copied');
    expect(share).not.toHaveBeenCalled();
  });

  it('fails when neither the share sheet nor the clipboard works', async () => {
    expect(await sendLink(DATA, {})).toBe('failed');
    const blocked = target({ clipboard: { writeText: async () => Promise.reject(new Error('denied')) } });
    expect(await sendLink(DATA, blocked)).toBe('failed');
  });

  it('shares the address it is given, with the preview language', () => {
    expect(fluentAddress('pt-BR', 'https://fluent.barolab.dev')).toBe('https://fluent.barolab.dev/?lang=pt-BR');
  });

  it('shares the address the page names, not the one it was opened from (0123)', () => {
    vi.stubGlobal('location', { origin: 'https://fluent.jfbaro.workers.dev' });
    vi.stubGlobal('document', {
      querySelector: () => ({ getAttribute: () => 'https://fluent.barolab.dev/' })
    });
    expect(fluentAddress('fr')).toBe('https://fluent.barolab.dev/?lang=fr');
    vi.unstubAllGlobals();
  });
});

describe('sharing Fluent', () => {
  beforeEach(() => {
    counted.length = 0;
    vi.stubGlobal('location', { origin: 'https://fluent.example' });
  });

  it('counts where the tap came from and how it ended, and tells the learner when the link was copied', async () => {
    vi.stubGlobal('navigator', target());
    const notes: string[] = [];
    expect(await shareFluent('settings', (m) => notes.push(m))).toBe('copied');
    expect(counted).toEqual(['share.settings', 'share.copied']);
    expect(notes).toEqual(['linkCopied']);
  });

  it('keeps the preview language when the phone can only copy a link', async () => {
    const phone = target({});
    vi.stubGlobal('navigator', { ...phone, languages: ['ja', 'es-MX', 'fr'] });
    expect(await shareFluent('settings', vi.fn())).toBe('copied');
    expect(phone.copied).toEqual(['https://fluent.example/?lang=es']);
  });

  it('says nothing more after the share sheet', async () => {
    const share = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', target({ share }));
    const notes: string[] = [];
    expect(await shareFluent('invitation', (m) => notes.push(m))).toBe('sent');
    expect(share).toHaveBeenCalledWith({
      title: 'appName',
      text: 'I think you’d like Fluent.',
      url: 'https://fluent.example/?lang=en'
    });
    expect(counted).toEqual(['share.invitation', 'share.sent']);
    expect(notes).toEqual([]);
  });

  it('shows the address to copy by hand when nothing else works', async () => {
    vi.stubGlobal('navigator', {});
    const notes: string[] = [];
    expect(await shareFluent('settings', (m) => notes.push(m))).toBe('failed');
    expect(notes).toEqual(['shareFailed {"url":"https://fluent.example/?lang=en"}']);
  });
});
