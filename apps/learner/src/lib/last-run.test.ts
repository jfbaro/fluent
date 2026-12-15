import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A page: its storage survives a "restart" (a fresh import of the module), its listeners do not */
let store: Map<string, string>;
let listeners: Map<string, ((e: { persisted?: boolean }) => void)[]>;
let visibility: 'visible' | 'hidden';

function page() {
  listeners = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v)
  });
  vi.stubGlobal('document', {
    get visibilityState() {
      return visibility;
    }
  });
  vi.stubGlobal('addEventListener', (type: string, fn: (e: { persisted?: boolean }) => void) =>
    listeners.set(type, [...(listeners.get(type) ?? []), fn])
  );
}

const fire = (type: string, e: { persisted?: boolean } = {}) => listeners.get(type)?.forEach((fn) => fn(e));

/** A new launch: the module starts afresh, as on a reload */
async function launch(generation = 12) {
  vi.resetModules();
  page();
  const mod = await import('./last-run.ts');
  return { ...mod, last: mod.beginRun(generation) };
}

beforeEach(() => {
  store = new Map();
  visibility = 'visible';
});

describe('how the last launch ended (decision 0116)', () => {
  it('says nothing on the first launch, nor after one that closed normally', async () => {
    const first = await launch();
    expect(first.last).toBeNull();
    first.runShown();
    first.runScreen('library');
    visibility = 'hidden';
    fire('visibilitychange');
    visibility = 'visible';
    expect((await launch()).last).toBeNull();
  });

  it('finds a crash: the page ended on screen after its first screen, and names the screen', async () => {
    const first = await launch(12);
    first.runShown();
    first.runScreen('study');
    first.runScreen('listen-player');
    // The page ends here without hiding: the browser or the phone ended it.
    expect((await launch(12)).last).toEqual({ kind: 'crash', generation: 12, where: 'listen-player' });
  });

  it('finds a launch that never showed its first screen, with its release', async () => {
    await launch(13);
    expect((await launch(12)).last).toEqual({ kind: 'launch', generation: 13, where: '' });
  });

  it('says nothing when the launch was left before its first screen, or ended in the background', async () => {
    await launch();
    visibility = 'hidden';
    fire('visibilitychange');
    visibility = 'visible';
    expect((await launch()).last).toBeNull();

    const shown = await launch();
    shown.runShown();
    fire('pagehide');
    expect((await launch()).last).toBeNull();
  });

  it('counts a page back from the back-forward cache as on screen again', async () => {
    const first = await launch();
    first.runShown();
    fire('pagehide');
    fire('pageshow', { persisted: true });
    expect((await launch()).last?.kind).toBe('crash');
  });

  it('ignores a damaged record, and works without storage', async () => {
    store.set('fluent.run', '{"v":true,"s":"yes"');
    expect((await launch()).last).toBeNull();
    store.set('fluent.run', JSON.stringify({ v: true, s: true, g: -3, w: 42 }));
    expect((await launch()).last).toEqual({ kind: 'crash', generation: 0, where: '' });
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    });
    vi.resetModules();
    const { beginRun, runShown } = await import('./last-run.ts');
    expect(beginRun(1)).toBeNull();
    expect(() => runShown()).not.toThrow();
  });
});
