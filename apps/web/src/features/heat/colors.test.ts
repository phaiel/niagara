import { expect, test } from 'vitest';
import { colorOf, HALF_RANGE_F, parseHex, parseRgb, type Scale } from './colors.ts';

const scale: Scale = { cold: [0, 0, 200], middle: [255, 255, 255], hot: [200, 0, 0] };

test('the target is the middle color, and each end is its own color', () => {
  expect(colorOf(0, scale)).toEqual(scale.middle);
  expect(colorOf(-HALF_RANGE_F, scale)).toEqual(scale.cold);
  expect(colorOf(2 * HALF_RANGE_F, scale)).toEqual(scale.hot);
});
test('half way is half the change', () => {
  expect(colorOf(HALF_RANGE_F / 2, scale)).toEqual([228, 128, 128]);
});
test.each([
  ['#fff', [255, 255, 255]],
  [' #ee5a24', [238, 90, 36]],
])('%s', (hex, rgb) => {
  expect(parseHex(hex)).toEqual(rgb);
});
test.each([
  ['rgb(43, 134, 227)', [43, 134, 227]],
  ['#28292c', [40, 41, 44]],
])('%s as a used color', (color, rgb) => {
  expect(parseRgb(color)).toEqual(rgb);
});
