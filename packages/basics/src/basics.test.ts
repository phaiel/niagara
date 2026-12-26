import { expect, test } from 'vitest';
import {
  MINUTES_PER_DAY,
  MS_PER_DAY,
  mean,
  RADIANS_PER_DEGREE,
  RIGHT_ANGLE,
  SECONDS_PER_DAY,
  sum,
} from './index.ts';

test('a day is as long as a day', () => {
  expect([MINUTES_PER_DAY, SECONDS_PER_DAY, MS_PER_DAY]).toEqual([1440, 86_400, 86_400_000]);
});

test('sums and averages', () => {
  expect(sum(new Set([1, 2, 4]))).toBe(7);
  expect(sum([])).toBe(0);
  expect(mean([1, 2, 6])).toBe(3);
  expect(mean([])).toBeNaN();
  expect(Math.sin(RIGHT_ANGLE * RADIANS_PER_DEGREE)).toBe(1);
});
