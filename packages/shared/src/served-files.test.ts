import { describe, expect, it } from 'vitest';
import { byteRange, contentRange, contentTypeFor } from './served-files.ts';

describe('served files', () => {
  it('names the content type by extension, whatever its case', () => {
    expect(contentTypeFor('/audio/ab.MP3')).toBe('audio/mpeg');
    expect(contentTypeFor('/assets/app.js')).toBe('text/javascript; charset=utf-8');
    expect(contentTypeFor('/content/x.bin')).toBe('application/octet-stream');
  });

  it('reads the one range a media element asks for', () => {
    expect(byteRange(null, 100)).toBeNull();
    expect(byteRange('bytes=0-', 100)).toEqual({ offset: 0, length: 100 });
    expect(byteRange('bytes=10-19', 100)).toEqual({ offset: 10, length: 10 });
    expect(byteRange('bytes=90-500', 100)).toEqual({ offset: 90, length: 10 });
    expect(byteRange('bytes=-30', 100)).toEqual({ offset: 70, length: 30 });
  });

  it('refuses a range that is malformed, empty, past the end or in several parts', () => {
    for (const header of ['bytes=-', 'bytes=-0', 'bytes=100-', 'bytes=20-10', 'bytes=0-1,5-6', 'items=0-1'])
      expect(byteRange(header, 100)).toBe('invalid');
  });

  it('writes Content-Range for a part and for a refusal', () => {
    expect(contentRange({ offset: 10, length: 10 }, 100)).toBe('bytes 10-19/100');
    expect(contentRange(null, 100)).toBe('bytes */100');
  });
});
