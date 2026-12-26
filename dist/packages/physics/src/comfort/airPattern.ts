// How far the air at seated height differs from its area's average, spot by spot. Solved in 3D once per house by
// `python -m niagara_analytics air` and stored in results/. It feeds the temperature map and is never shown.
import todayAir from '../../results/today.air.json' with { type: 'json' };
import type { Network } from '../solve/network.ts';
import type { SteadyState } from '../solve/steady.ts';
import { COMFORT } from './settings.ts';

type AirResult = {
  /** Tenths of a degree per plan cell, by level: with the emitters on, and off. */
  on: Record<string, number[]>;
  off: Record<string, number[]>;
  /** Indoors less outdoors when it was solved. */
  difference_f: number;
};

const RESULTS: Record<string, AirResult> = { today: todayAir };
const TENTH = 0.1;

/** Air temperature at every cell. A house that was never solved in 3D keeps the plan's own field. */
export function seatedAir(
  { house, grid }: Network,
  state: SteadyState,
  heating: ReadonlySet<string>,
): Float64Array {
  const result = RESULTS[house.id];
  if (!result) return state.field;
  return state.field.map((_, k) => {
    const cell = grid.cells[k];
    const mean = cell && state.temperatures.get(cell.area);
    if (!cell || mean === undefined) return Number.NaN;
    const pattern = (heating.has(cell.area) ? result.on : result.off)[cell.level];
    const offset = (pattern?.[cell.j * grid.columns + cell.i] ?? 0) * TENTH;
    const drive = Math.max(0, mean - state.climate.outdoorF) / result.difference_f;
    return mean + offset * drive ** COMFORT.airExponent;
  });
}
