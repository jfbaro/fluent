/** A signed-in score must be a fresh launch of the same installation. */
import { expect, it, vi } from 'vitest';
import { measureInstalled } from './lighthouse-samples.mjs';

const url = 'http://127.0.0.1:8787/progress';
function report(served = true, finalDisplayedUrl = url) {
  return {
    lhr: { finalDisplayedUrl },
    artifacts: {
      DevtoolsLog: [
        {
          method: 'Network.responseReceived',
          params: { type: 'Document', response: { url, fromServiceWorker: served } }
        }
      ]
    }
  };
}

it('reopens the same installation for each Lighthouse sample (R427)', async () => {
  const events = [];
  const open = async (dir) => {
    events.push('open ' + dir);
    return { close: async () => events.push('close') };
  };
  const measure = async () => {
    events.push('measure');
    return report();
  };
  for (let i = 0; i < 2; i++) await measureInstalled(url, 'profile', open, measure);
  expect(events).toEqual(['open profile', 'measure', 'close', 'open profile', 'measure', 'close']);
});

it('rejects a network load or a redirect and closes the browser even if the audit fails', async () => {
  const close = vi.fn();
  const run = (measure) => measureInstalled(url, 'profile', async () => ({ close }), measure);
  await expect(run(async () => report(false))).rejects.toThrow(/progress/);
  await expect(run(async () => report(true, 'http://127.0.0.1:8787/welcome'))).rejects.toThrow(/progress/);
  await expect(
    run(async () => {
      throw new Error('audit failed');
    })
  ).rejects.toThrow('audit failed');
  expect(close).toHaveBeenCalledTimes(3);
});
