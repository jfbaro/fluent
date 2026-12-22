import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DUR_SLOW_MS } from '../lib/motion.ts';
import { libraryPages, listenScreens, openTab, sectionOf } from './section-code.ts';

const { router, app, prepare, attach } = vi.hoisted(() => {
  const router = {
    route: { path: '/' },
    toTab: vi.fn((path: string) => {
      router.route = { path };
    })
  };
  return { router, app: { db: {} }, prepare: vi.fn(), attach: vi.fn() };
});
vi.mock('../lib/router.svelte.ts', () => ({ router }));
vi.mock('../lib/app.svelte.ts', () => ({ app }));
vi.mock('../lib/study/study.svelte.ts', () => ({ study: { revision: 3 } }));
vi.mock('./library-pages.ts', () => ({ progressRead: { prepare } }));
vi.mock('./listen-screens.ts', () => ({ listenRead: { prepare } }));

describe('the wait for a tab', () => {
  beforeAll(async () => {
    await Promise.all([libraryPages(), listenScreens()]);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    router.route = { path: '/' };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('only warms code on pointer down and switches as soon as the actual tap is ready', async () => {
    await sectionOf('/progress');
    expect(prepare).not.toHaveBeenCalled();
    prepare.mockReturnValueOnce({ ready: Promise.resolve(), attach });
    await openTab('/progress', () => true);
    expect(prepare).toHaveBeenCalledWith(app.db, 3);
    expect(router.route.path).toBe('/progress');
    expect(attach.mock.calls[0]?.[0]).toBe(router.route);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hands off a slow read at the limit and never switches again when the data arrives', async () => {
    let finish!: () => void;
    const ready = new Promise<void>((done) => (finish = done));
    prepare.mockReturnValueOnce({ ready, attach });
    const tapped = openTab('/listen', () => true);
    await vi.advanceTimersByTimeAsync(DUR_SLOW_MS - 1);
    expect(router.route.path).toBe('/');
    await vi.advanceTimersByTimeAsync(1);
    await tapped;
    expect(router.route.path).toBe('/listen');
    expect(attach).toHaveBeenCalledOnce();
    finish();
    await ready;
    expect(router.toTab).toHaveBeenCalledOnce();
  });

  it.each(['a later tap', 'another visit', 'another account'])('drops the pending visit after %s', async (cause) => {
    let latest = true;
    prepare.mockReturnValueOnce({ ready: new Promise<void>(() => {}), attach });
    const tapped = openTab('/progress', () => latest);
    await vi.advanceTimersByTimeAsync(1);
    expect(prepare).toHaveBeenCalledOnce();
    if (cause === 'a later tap') latest = false;
    if (cause === 'another visit') router.route = { path: '/' };
    if (cause === 'another account') app.db = {};
    await vi.advanceTimersByTimeAsync(DUR_SLOW_MS);
    await tapped;
    expect(router.toTab).not.toHaveBeenCalled();
    expect(attach).not.toHaveBeenCalled();
  });

  it('opens the screen to handle its own read failure without waiting for the limit', async () => {
    prepare.mockImplementationOnce(() => ({ ready: Promise.reject(new Error('offline')), attach }));
    await openTab('/listen', () => true);
    expect(router.route.path).toBe('/listen');
    expect(attach).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
