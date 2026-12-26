/** Gaussian elimination with pivoting, for a handful of unknowns. */
export function solveDense(matrix: number[][], known: number[]): number[] {
  const rows = matrix.map((row, i) => [...row, known[i] ?? 0]);
  const value = (r: number, c: number) => rows[r]?.[c] ?? 0;
  const size = known.length;
  for (let column = 0; column < size; column++) {
    const below = Array.from({ length: size - column }, (_, i) => column + i);
    const pivot = below.reduce((best, r) =>
      Math.abs(value(r, column)) > Math.abs(value(best, column)) ? r : best,
    );
    swap(rows, column, pivot);
    const top = rows[column] ?? [];
    for (const [r, row] of rows.entries())
      if (r !== column) eliminate(row, top, value(r, column) / value(column, column), column);
  }
  return rows.map((row, i) => (row[size] ?? 0) / (row[i] ?? 0));
}

function swap(rows: number[][], a: number, b: number) {
  const [first, second] = [rows[a], rows[b]];
  if (!first || !second) return;
  rows[a] = second;
  rows[b] = first;
}

function eliminate(row: number[], top: number[], factor: number, from: number) {
  if (factor === 0) return;
  for (let c = from; c < row.length; c++) row[c] = (row[c] ?? 0) - factor * (top[c] ?? 0);
}
