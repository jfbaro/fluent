import { afterEach, expect, it, vi } from 'vitest';
import type { CardTurn } from './card-turn.ts';
import { swipe } from './swipe.ts';

afterEach(() => vi.unstubAllGlobals());

it.each(['slide', 'fade'] as const)('clears the armed label before reversing a declined %s', async (mode) => {
  const handlers = new Map<string, (event: object) => void | Promise<void>>();
  let paint!: FrameRequestCallback;
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    paint = callback;
    return 1;
  });
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('navigator', { vibrate: vi.fn() });
  const dataset = { swipe: '', armed: '' };
  const returning: (typeof dataset)[] = [];
  const node = {
    dataset,
    offsetWidth: 360,
    closest: () => null,
    setPointerCapture: vi.fn(),
    addEventListener: handlers.set.bind(handlers),
    removeEventListener: vi.fn(),
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    animate: () => ({
      finished: Promise.resolve(),
      reverse: () => returning.push({ ...dataset }),
      cancel: vi.fn()
    })
  } as unknown as HTMLElement;
  const arriving = vi.fn();
  const settle = vi.fn().mockResolvedValue(undefined);
  const action = swipe(node, {
    active: () => true,
    verticalAllowed: () => true,
    turn: { slideMode: () => mode, settle } as unknown as CardTurn,
    commit: async () => false,
    arriving
  });
  const finger = { target: node, button: 0, pointerId: 1, isPrimary: true, clientY: 150, preventDefault: vi.fn() };
  await handlers.get('pointerdown')!({ ...finger, clientX: 300, timeStamp: 0 });
  await handlers.get('pointermove')!({ ...finger, clientX: 100, timeStamp: 30 });
  paint(35);
  expect(dataset).toEqual({ swipe: 'left', armed: 'true' });
  await handlers.get('pointerup')!({ ...finger, clientX: 100, timeStamp: 50, type: 'pointerup' });
  expect(returning).toEqual([{ swipe: '', armed: '' }]);
  expect(settle).toHaveBeenCalledOnce();
  expect(arriving).not.toHaveBeenCalled();
  action.destroy();
});
