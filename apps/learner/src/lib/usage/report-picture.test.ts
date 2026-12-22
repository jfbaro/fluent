import { expect, it } from 'vitest';
import { fitSide, PICTURE_SIDE_PX, pictureText } from './report-picture.ts';

it('shrinks a tall phone screenshot to the longest side and keeps its shape', () => {
  expect(fitSide(1179, 2556)).toEqual({ width: 590, height: PICTURE_SIDE_PX });
});

it('never enlarges a small picture', () => {
  expect(fitSide(300, 200)).toEqual({ width: 300, height: 200 });
});

it('cuts the data URL prefix off', () => {
  expect(pictureText('data:image/jpeg;base64,/9j/AAAA')).toBe('/9j/AAAA');
});
