import { expect, it } from 'vitest';
import { localWorkerUrl, workerPath } from './local-worker.mjs';

it('the test edge accepts paths only on its chosen local Worker (R260)', () => {
  expect(workerPath('/assets/app.js?v=2')).toBe('/assets/app.js?v=2');
  expect(workerPath('/')).toBe('/');
  for (const target of ['//other.invalid/file', 'http://other.invalid/', '/\\other.invalid/', 'relative']) {
    expect(workerPath(target), target).toBeNull();
  }
  expect(() => localWorkerUrl('http://other.invalid:8787')).toThrow('local Worker only');
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
    expect(localWorkerUrl('http://' + host + ':8888/').port).toBe('8888');
  }
});
