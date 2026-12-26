// Cholesky for a symmetric balance whose unknowns only touch near neighbours, stored as rows of the lower band.

export type Link = [a: number, b: number, conductance: number];
export type Solver = (heat: Float64Array) => Float64Array;

type Band = { rows: Float64Array; width: number; size: number };

/** Where column `j` of row `i` sits. */
const slot = ({ width }: Band, i: number, j: number) => i * width + j - i + width - 1;
const get = (band: Band, i: number, j: number) => band.rows[slot(band, i, j)] ?? 0;
const firstIn = ({ width }: Band, i: number) => Math.max(0, i - width + 1);

function add(band: Band, i: number, j: number, value: number) {
  band.rows[slot(band, i, j)] = get(band, i, j) + value;
}

function assemble(links: Link[], losses: Float64Array): Band {
  const reach = links.reduce((widest, [a, b]) => Math.max(widest, Math.abs(a - b)), 0);
  const size = losses.length;
  const band: Band = { rows: new Float64Array(size * (reach + 1)), width: reach + 1, size };
  for (const [i, loss] of losses.entries()) add(band, i, i, loss);
  for (const [a, b, g] of links) {
    add(band, a, a, g);
    add(band, b, b, g);
    add(band, Math.max(a, b), Math.min(a, b), -g);
  }
  return band;
}

function dot(band: Band, i: number, j: number): number {
  const { rows } = band;
  const from = Math.max(firstIn(band, i), firstIn(band, j));
  let left = slot(band, i, from);
  let right = slot(band, j, from);
  let sum = 0;
  for (let k = from; k < j; k++) sum += (rows[left++] ?? 0) * (rows[right++] ?? 0);
  return sum;
}

function factorize(band: Band) {
  for (let i = 0; i < band.size; i++)
    for (let j = firstIn(band, i); j <= i; j++) {
      const rest = get(band, i, j) - dot(band, i, j);
      if (j === i && rest <= 0) throw new Error(`Cell ${i} loses no heat and touches no other`);
      band.rows[slot(band, i, j)] = j === i ? Math.sqrt(rest) : rest / get(band, j, j);
    }
}

function substitute(band: Band, heat: Float64Array): Float64Array {
  const x = Float64Array.from(heat);
  const at = (i: number) => x[i] ?? 0;
  for (let i = 0; i < band.size; i++) {
    let sum = at(i);
    for (let k = firstIn(band, i); k < i; k++) sum -= get(band, i, k) * at(k);
    x[i] = sum / get(band, i, i);
  }
  for (let i = band.size - 1; i >= 0; i--) {
    const value = at(i) / get(band, i, i);
    x[i] = value;
    for (let k = firstIn(band, i); k < i; k++) x[k] = at(k) - get(band, i, k) * value;
  }
  return x;
}

/** Factors the network once; each solve after that gives the temperature rise for a heat input. */
export function bandedSolver(links: Link[], losses: Float64Array): Solver {
  const band = assemble(links, losses);
  factorize(band);
  return (heat) => substitute(band, heat);
}
