import { describe, expect, it } from 'vitest';
import { openLibraryAt, recallLibrary, rememberLibrary } from './library-memo.ts';

describe('the Library view to open with', () => {
  it('opens at the filter another screen asked for, once', () => {
    rememberLibrary('a', { q: 'circle', f: 'mine', top: 400 });
    openLibraryAt('hidden');
    expect(recallLibrary('a', false)).toEqual({ q: '', f: 'hidden', top: 0 });
    expect(recallLibrary('a', false)).toEqual({ q: '', f: 'all', top: 0 });
  });

  it('gives the remembered view back only on Back, for the same account', () => {
    rememberLibrary('a', { q: 'circle', f: 'mine', top: 400 });
    expect(recallLibrary('b', true)).toEqual({ q: '', f: 'all', top: 0 });
    rememberLibrary('a', { q: 'circle', f: 'mine', top: 400 });
    expect(recallLibrary('a', true)).toEqual({ q: 'circle', f: 'mine', top: 400 });
  });
});
