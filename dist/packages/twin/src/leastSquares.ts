import { FIT } from './settings.ts';

// Finds the numbers that make a list of misses as small as they can be: Gauss and Newton's method, held back where the
// problem bends (Levenberg and Marquardt).

export type Fit = {
  x: number[];
  /** How sure it is: the variance of each number, and how they vary together. */
  covariance: number[][];
};

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] ?? 0) * (b[i] ?? 0);
  return sum;
};

/** Squares are kinder to small misses than to large ones: past the limit a miss counts in proportion (Huber). */
const tamed = (misses: number[]): number[] =>
  misses.map((miss) => {
    const size = Math.abs(miss);
    if (size <= FIT.outlier) return miss;
    return Math.sign(miss) * Math.sqrt(2 * FIT.outlier * size - FIT.outlier ** 2);
  });

/** Takes as much of `pivot` from a row as leaves nothing in the column `i`. */
function clear(row: number[], pivot: number[], i: number) {
  const share = (row[i] ?? 0) / (pivot[i] ?? 1);
  for (let k = i; k < row.length; k++) row[k] = (row[k] ?? 0) - share * (pivot[k] ?? 0);
}

/** Solves a small symmetric system, for several right sides at once, by elimination. */
function solve(matrix: number[][], sides: number[][]): number[][] {
  const rows = matrix.map((row, i) => [...row, ...sides.map((side) => side[i] ?? 0)]);
  for (const [i, pivot] of rows.entries())
    for (const row of rows) if (row !== pivot) clear(row, pivot, i);
  return sides.map((_, s) => rows.map((row, i) => (row[matrix.length + s] ?? 0) / (row[i] ?? 1)));
}

const identity = (size: number) =>
  Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (_v, j) => (i === j ? 1 : 0)),
  );

/**
 * `missesOf` gives the misses in deviations: 1 is as far off as is usual. `spreads` says how far each number may well be
 * from zero before anything is measured, so what the measurements cannot tell stays near zero.
 */
export function leastSquares(
  missesOf: (x: number[]) => number[],
  spreads: number[],
  start: number[],
): Fit {
  const all = (x: number[]) => [
    ...tamed(missesOf(x)),
    ...x.map((value, i) => value / (spreads[i] ?? 1)),
  ];
  let x = start;
  let misses = all(x);
  let damping: number = FIT.damping.first;
  let curvature: number[][] = identity(x.length);
  const slopes = () =>
    x.map((_, i) => {
      const nudged = all(x.map((value, k) => (k === i ? value + FIT.nudge : value)));
      return nudged.map((miss, k) => (miss - (misses[k] ?? 0)) / FIT.nudge);
    });

  let columns = slopes();
  for (let round = 0; round < FIT.maxRounds; round++) {
    curvature = columns.map((a) => columns.map((b) => dot(a, b)));
    const held = curvature.map((row, i) => row.map((v, k) => (i === k ? v * (1 + damping) : v)));
    const [move = []] = solve(held, [columns.map((a) => -dot(a, misses))]);
    if (Math.max(...move.map(Math.abs)) < FIT.settled) break;
    const next = x.map((value, i) => value + (move[i] ?? 0));
    const after = all(next);
    if (dot(after, after) < dot(misses, misses)) {
      [x, misses] = [next, after];
      damping *= FIT.damping.eased;
      columns = slopes();
    } else damping *= FIT.damping.raised;
  }
  return { x, covariance: solve(curvature, identity(x.length)) };
}
