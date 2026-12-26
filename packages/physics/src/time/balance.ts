// The heat balance of one step: a row for every temperature solved for, a column for each of those and for each place
// whose temperature is known. It is symmetric, and small enough to factor afresh every minute.

/** Heat flows between numbered places. Those solved for come first, then those known. */
export type Balance = { solved: number; width: number; rows: Float64Array; heat: Float64Array };

export const emptyBalance = (solved: number, known: number): Balance => ({
  solved,
  width: solved + known,
  rows: new Float64Array(solved * (solved + known)),
  heat: new Float64Array(solved),
});

export const copyOf = (balance: Balance): Balance => ({
  ...balance,
  rows: balance.rows.slice(),
  heat: balance.heat.slice(),
});

export function add({ solved, width, rows }: Balance, row: number, column: number, ua: number) {
  if (row < solved) rows[row * width + column] = (rows[row * width + column] ?? 0) + ua;
}

export function give({ solved, heat }: Balance, place: number, btuh: number) {
  if (place < solved) heat[place] = (heat[place] ?? 0) + btuh;
}

export function join(balance: Balance, from: number, to: number, ua: number) {
  add(balance, from, from, ua);
  add(balance, to, to, ua);
  add(balance, from, to, -ua);
  add(balance, to, from, -ua);
}

/** Moves what the known places give to the other side of the balance. */
function rightSide({ solved, width, rows, heat }: Balance, known: number[]): Float64Array {
  const right = heat.slice();
  for (let r = 0; r < solved; r++)
    for (let c = solved; c < width; c++)
      right[r] = (right[r] ?? 0) - (rows[r * width + c] ?? 0) * (known[c - solved] ?? 0);
  return right;
}

/** Sum of products along two rows. */
function dot(rows: Float64Array, a: number, b: number, count: number): number {
  let sum = 0;
  for (let k = 0; k < count; k++) sum += (rows[a + k] ?? 0) * (rows[b + k] ?? 0);
  return sum;
}

/** Replaces the lower half of the rows with their Cholesky factor. */
function factor({ solved, width, rows }: Balance) {
  for (let i = 0; i < solved; i++) {
    const row = i * width;
    for (let j = 0; j < i; j++) {
      const above = j * width;
      const rest = (rows[row + j] ?? 0) - dot(rows, row, above, j);
      rows[row + j] = rest / (rows[above + j] ?? 1);
    }
    rows[row + i] = Math.sqrt((rows[row + i] ?? 0) - dot(rows, row, row, i));
  }
}

/** The temperatures that balance it. Uses the balance up. */
export function solve(balance: Balance, known: number[]): number[] {
  const x = rightSide(balance, known);
  factor(balance);
  const { solved, width, rows } = balance;
  const at = (i: number, k: number) => rows[i * width + k] ?? 0;
  for (let i = 0; i < solved; i++) {
    const found = (x[i] ?? 0) / at(i, i);
    x[i] = found;
    for (let k = i + 1; k < solved; k++) x[k] = (x[k] ?? 0) - at(k, i) * found;
  }
  for (let i = solved - 1; i >= 0; i--) {
    const found = (x[i] ?? 0) / at(i, i);
    x[i] = found;
    for (let k = 0; k < i; k++) x[k] = (x[k] ?? 0) - at(i, k) * found;
  }
  return [...x];
}
