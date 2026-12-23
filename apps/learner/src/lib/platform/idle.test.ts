import { afterEach, expect, it, vi } from 'vitest';
import { whenIdle } from './idle.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('leaves the work to the browser’s idle moment, with a time by which it runs anyway', () => {
  const requestIdleCallback = vi.fn();
  vi.stubGlobal('window', { requestIdleCallback });
  const work = vi.fn();
  whenIdle(work, 4000);
  expect(work).not.toHaveBeenCalled();
  expect(requestIdleCallback).toHaveBeenCalledWith(work, { timeout: 4000 });
});

it('waits a moment where the browser has no idle callback, as Safari has none', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', {});
  const work = vi.fn();
  whenIdle(work);
  expect(work).not.toHaveBeenCalled();
  vi.advanceTimersByTime(199);
  expect(work).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(work).toHaveBeenCalledOnce();
});
