import { expect, test } from 'vitest';
import { btuh, degrees, roomDegrees, span, stateWord } from './format.ts';

test.each([
  [btuh(10_725), '10,730 Btu/h'],
  [btuh(null), '–'],
  [degrees(-10), '−10°'],
  [degrees(-0.2), '0°'],
  [roomDegrees(68.45), '68.5°'],
  [roomDegrees(Number.NaN), '–'],
  [span(20), 'Now'],
  [span(5400), '2 h'],
  [stateWord('valve', true), 'Open'],
  [stateWord('call', null), '–'],
])('%s', (written, expected) => {
  expect(written).toBe(expected);
});
