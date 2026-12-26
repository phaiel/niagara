import type { HeatModel } from '../model.ts';
import { ceilingFt } from '../plan/size.ts';
import type { SteadyState } from '../solve/steady.ts';
import { seatedAir } from './airPattern.ts';
import { surroundings, type WarmSurfaces } from './faces.ts';
import { viewAround, viewOfLevel } from './look.ts';
import { COMFORT } from './settings.ts';
import { soften } from './soften.ts';

/** Shifts each area so that it averages the temperature its thermostat reads, or its air is worked out to be. */
function levelTo(state: SteadyState, cellsOf: ReadonlyMap<string, number[]>, felt: Float64Array) {
  for (const [area, cells] of cellsOf) {
    const mean = cells.reduce((sum, k) => sum + (felt[k] ?? 0), 0) / cells.length;
    const off = (state.temperatures.get(area) ?? mean) - mean;
    for (const k of cells) felt[k] = (felt[k] ?? 0) + off;
  }
}

/**
 * What each spot of the plan feels like, °F. Walls, windows and radiators shape a room; its thermostat sets the level.
 */
export function temperatureMap(
  { network, paths }: HeatModel,
  state: SteadyState,
  { shut, warm }: { shut: ReadonlySet<string>; warm: WarmSurfaces },
): Float64Array {
  const { grid, house } = network;
  const heating = new Set([...warm.radiators, ...warm.floors].map((w) => w.area));
  const air = seatedAir(network, state, heating);
  const scene = surroundings({ network, paths, state, air, shut, warm });
  const around = viewAround(scene, grid.cells.length);
  const upward = ceilingFt(house, grid.levels[0] ?? 0) - COMFORT.seatedFt;
  const up = viewOfLevel(grid, scene.above, upward);
  const down = viewOfLevel(grid, scene.below, COMFORT.seatedFt);
  const felt = air.map((f, k) => {
    const levels = ((up[k] ?? 0) + (down[k] ?? 0)) / 2;
    const seen = COMFORT.wallsShare * (around[k] ?? 0) + (1 - COMFORT.wallsShare) * levels;
    return COMFORT.airShare * f + (1 - COMFORT.airShare) * seen;
  });
  levelTo(state, grid.cellsOf, felt);
  return soften(felt, scene.opensTo);
}
