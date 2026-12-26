import { expect, test } from 'vitest';
import {
  MINUTES_PER_DAY,
  MS_PER_DAY,
  mean,
  midnightIn,
  RADIANS_PER_DEGREE,
  RIGHT_ANGLE,
  SECONDS_PER_DAY,
  sum,
} from './index.ts';

test('a day is as long as a day', () => {
  expect([MINUTES_PER_DAY, SECONDS_PER_DAY, MS_PER_DAY]).toEqual([1440, 86_400, 86_400_000]);
});

test('midnight follows the zone, not the machine', () => {
  const evening = new Date('2026-12-25T21:15:00-05:00');
  expect(midnightIn('America/New_York', evening)).toBe(Date.parse('2026-12-25T05:00:00Z'));
  expect(midnightIn('UTC', evening)).toBe(Date.parse('2026-12-26T00:00:00Z'));
  expect(midnightIn('America/New_York', evening, 1)).toBe(Date.parse('2026-12-24T05:00:00Z'));
});

test('sums and averages', () => {
  expect(sum(new Set([1, 2, 4]))).toBe(7);
  expect(sum([])).toBe(0);
  expect(mean([1, 2, 6])).toBe(3);
  expect(mean([])).toBeNaN();
  expect(Math.sin(RIGHT_ANGLE * RADIANS_PER_DEGREE)).toBe(1);
});
