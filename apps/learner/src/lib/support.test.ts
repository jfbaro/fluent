import { describe, expect, it } from 'vitest';
import { supportDestinations } from './support.ts';

describe('support destinations', () => {
  it('stays hidden until a destination is set', () => {
    expect(supportDestinations({ creator: 'Jean', kofi: '', pixKey: '' })).toBeNull();
  });

  it('builds the Ko-fi page address from the page name', () => {
    expect(supportDestinations({ creator: 'Jean', kofi: 'jeanbaro', pixKey: '' })).toEqual({
      kofiUrl: 'https://ko-fi.com/jeanbaro',
      pixKey: null
    });
  });

  it('refuses anything that is not a plain Ko-fi page name', () => {
    expect(supportDestinations({ creator: 'Jean', kofi: 'evil.com/x', pixKey: '' })).toBeNull();
    expect(supportDestinations({ creator: 'Jean', kofi: 'https://ko-fi.com/jean', pixKey: '' })).toBeNull();
  });

  it('offers Pix alone or with Ko-fi', () => {
    expect(supportDestinations({ creator: 'Jean', kofi: '', pixKey: ' jean@example.com ' })).toEqual({
      kofiUrl: null,
      pixKey: 'jean@example.com'
    });
  });
});
