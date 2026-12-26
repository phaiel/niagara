import { expect, test } from 'vitest';
import { leastSquares } from './leastSquares.ts';

const times = Array.from({ length: 40 }, (_, i) => i / 10);
/** A falling curve, its height and speed unknown. */
const curve = ([height = 0, speed = 0]: number[], t: number) =>
  Math.exp(height) * Math.exp(-Math.exp(speed) * t);
const TRUE = [0.7, -0.4];

const fitTo = (seen: number[], spreads = [10, 10]) =>
  leastSquares((x) => times.map((t, i) => (curve(x, t) - (seen[i] ?? 0)) / 0.01), spreads, [0, 0]);

test('finds what a curve was drawn from', () => {
  const { x } = fitTo(times.map((t) => curve(TRUE, t)));
  expect(x[0]).toBeCloseTo(0.7, 2);
  expect(x[1]).toBeCloseTo(-0.4, 2);
});

test('a few wild readings do not pull it away', () => {
  const seen = times.map((t, i) => curve(TRUE, t) + (i % 13 === 5 ? 3 : 0));
  const { x } = fitTo(seen);
  expect(Math.abs((x[0] ?? 0) - 0.7)).toBeLessThan(0.05);
  expect(Math.abs((x[1] ?? 0) + 0.4)).toBeLessThan(0.05);
});

test('what the readings say nothing about stays where it was, as unsure as it was', () => {
  const { x, covariance } = leastSquares(([a = 0]) => [(a - 1) / 0.1], [10, 0.3], [0, 0]);
  expect(x[0]).toBeCloseTo(1, 2);
  expect(x[1]).toBeCloseTo(0, 6);
  expect(Math.sqrt(covariance[1]?.[1] ?? 0)).toBeCloseTo(0.3, 6);
});
