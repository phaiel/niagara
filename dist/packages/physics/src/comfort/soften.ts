import { PLAN_CELL_FT } from '../settings.ts';
import { SIDES, slot } from './faces.ts';
import { COMFORT } from './settings.ts';

/** Share of a difference traded per pass; a quarter or more would overshoot. */
const TRADE = 0.2;
const PASSES = Math.round((COMFORT.softenFt / PLAN_CELL_FT) ** 2 / (2 * TRADE));

function trade(values: Float64Array, opensTo: Int32Array): Float64Array {
  return values.map((value, k) => {
    let next = value;
    for (const s of SIDES.keys()) {
      const other = opensTo[slot(k, s)] ?? -1;
      if (other >= 0) next += TRADE * ((values[other] ?? 0) - value);
    }
    return next;
  });
}

/** Repeated trades between open neighbours add up to a Gaussian that goes through open doors and stops at walls. */
export const soften = (values: Float64Array, opensTo: Int32Array): Float64Array =>
  Array.from({ length: PASSES }).reduce<Float64Array>((now) => trade(now, opensTo), values);
