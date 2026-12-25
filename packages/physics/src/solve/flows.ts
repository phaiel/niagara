import { OUTDOORS } from '@niagara/house';
import type { Part } from '../envelope/heatPaths.ts';
import type { Network } from './network.ts';
import type { SteadyState } from './steady.ts';

/** Where an area's heat goes, Btu/h. A negative flow comes in. */
export type AreaFlows = { outdoors: Map<Part, number>; areas: Map<string, number> };

const add = <K>(map: Map<K, number>, key: K, amount: number) =>
  map.set(key, (map.get(key) ?? 0) + amount);

/** Every heat flow out of every area on the plan. */
export function flowsByArea(network: Network, state: SteadyState): Map<string, AreaFlows> {
  const { grid, links, outdoors, buffers } = network;
  const { field, climate, temperatures, doors } = state;
  const flows = new Map<string, AreaFlows>(
    [...grid.cellsOf.keys()].map((id) => [id, { outdoors: new Map(), areas: new Map() }]),
  );
  const areaOf = (cell: number) => grid.cells[cell]?.area ?? OUTDOORS;
  const at = (cell: number) => field[cell] ?? 0;
  const between = (from: string, to: string, btuh: number) => {
    const out = flows.get(from);
    const back = flows.get(to);
    if (out) add(out.areas, to, btuh);
    if (back) add(back.areas, from, -btuh);
  };

  for (const { cell, ua, part } of outdoors) {
    const leaving = flows.get(areaOf(cell));
    if (leaving) add(leaving.outdoors, part, ua * (at(cell) - climate.outdoorF));
  }
  for (const [a, b, g] of links)
    if (areaOf(a) !== areaOf(b)) between(areaOf(a), areaOf(b), g * (at(a) - at(b)));
  for (const { id, contacts } of buffers)
    for (const { cell, ua } of contacts)
      between(areaOf(cell), id, ua * (at(cell) - (temperatures.get(id) ?? 0)));
  for (const door of doors) between(...door.between, door.btuh);
  return flows;
}
