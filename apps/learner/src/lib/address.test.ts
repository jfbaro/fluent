import { describe, expect, it } from 'vitest';
import { fluentOrigin } from './address.ts';

const OPENED = 'https://fluent.jfbaro.workers.dev';
const at = (tag: string | null | undefined) => fluentOrigin({ tag: () => tag, origin: OPENED });

describe('the address Fluent is known by (0123)', () => {
  it('is the one the page names, whichever address it was opened from', () => {
    expect(at('https://fluent.barolab.dev/')).toBe('https://fluent.barolab.dev');
  });

  it('keeps only the origin of what the page names', () => {
    expect(at('https://fluent.barolab.dev/library?x=1')).toBe('https://fluent.barolab.dev');
  });

  it('is the address it was opened from when the page names none, or something that is not an address', () => {
    for (const tag of [null, undefined, '', 'not an address', 'javascript:alert(1)', 'data:text/html,x'])
      expect(at(tag), String(tag)).toBe(OPENED);
  });

  it('accepts a local address, so the dev server shares itself', () => {
    expect(at('http://127.0.0.1:8787/')).toBe('http://127.0.0.1:8787');
  });
});
