import { describe, expect, it } from 'vitest';
import { squareCrop } from './avatar-photo.ts';

describe('squareCrop', () => {
  it('takes the middle of a landscape picture', () => {
    expect(squareCrop(400, 200)).toEqual({ x: 100, y: 0, side: 200 });
  });
  it('takes the middle of a portrait picture', () => {
    expect(squareCrop(300, 500)).toEqual({ x: 0, y: 100, side: 300 });
  });
  it('keeps a square picture whole', () => {
    expect(squareCrop(256, 256)).toEqual({ x: 0, y: 0, side: 256 });
  });
});
