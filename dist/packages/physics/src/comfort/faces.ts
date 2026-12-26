import { OUTDOORS, type Rect, type Side } from '@niagara/house';
import type { HeatPath } from '../envelope/heatPaths.ts';
import { edgeCells } from '../plan/edges.ts';
import { ceilingFt } from '../plan/size.ts';
import { FLOOR_U, PARTITION_U, PLAN_CELL_FT } from '../settings.ts';
import type { Network } from '../solve/network.ts';
import { onPanel } from '../solve/sources.ts';
import type { SteadyState } from '../solve/steady.ts';
import { COMFORT } from './settings.ts';

/** The warm things in the house: radiators at their water's temperature, and floors at their surface's. */
export type WarmSurfaces = {
  radiators: { area: string; side: Side; span: [number, number]; heightFt: number; f: number }[];
  floors: { area: string; panels: Rect[]; f: number }[];
};

export const SIDES: readonly Side[] = ['right', 'back', 'left', 'front'];
/** Where one side of one cell is kept in an array of all of them. */
export const slot = (k: number, side: number) => k * SIDES.length + side;

/** What each side of each cell shows: the cell it opens onto, or the temperature of the face it ends at. */
export type Surroundings = {
  opensTo: Int32Array;
  faceF: Float64Array;
  above: Float64Array;
  below: Float64Array;
};

type Scene = {
  network: Network;
  paths: HeatPath[];
  state: SteadyState;
  air: Float64Array;
  shut: ReadonlySet<string>;
  warm: WarmSurfaces;
};

/** A face is as warm as the air beside it, less what the still air on it holds back. */
const face = (airF: number, u: number, beyondF: number) =>
  airF - Math.min(1, u * COMFORT.filmR) * (airF - beyondF);

/** Conductance and far-side temperature of the envelope at each side of each cell. */
function envelopeFaces({ network: { grid }, paths, state }: Scene) {
  const ua = new Float64Array(grid.cells.length * SIDES.length);
  const beyondF = new Float64Array(ua.length).fill(state.climate.outdoorF);
  for (const path of paths) {
    if (!(path.place && grid.cellsOf.has(path.area))) continue;
    const cells = edgeCells(grid, path.area, path.place.side, path.place.span);
    for (const k of cells) {
      const id = slot(k, SIDES.indexOf(path.place.side));
      ua[id] = (ua[id] ?? 0) + path.ua / cells.length;
      if (path.beyond !== OUTDOORS)
        beyondF[id] = state.temperatures.get(path.beyond) ?? state.climate.outdoorF;
    }
  }
  return { ua, beyondF };
}

function openDoorways({ network, shut }: Scene): Set<string> {
  const pairs = new Set<string>();
  for (const { id, cells, rises } of network.doorways) {
    if (rises || shut.has(id)) continue;
    for (const [i, k] of cells[0].entries()) {
      const other = cells[1][i] ?? -1;
      pairs.add(`${k}>${other}`).add(`${other}>${k}`);
    }
  }
  return pairs;
}

function radiatorFaces({ network: { grid }, warm }: Scene) {
  const faces = new Map<number, WarmSurfaces['radiators'][number]>();
  for (const radiator of warm.radiators)
    for (const k of edgeCells(grid, radiator.area, radiator.side, radiator.span))
      faces.set(slot(k, SIDES.indexOf(radiator.side)), radiator);
  return faces;
}

/** The temperature of the wall, window or radiator at one side of a cell. */
function faceReader(scene: Scene): (k: number, side: Side) => number {
  const { air, network } = scene;
  const { grid, barriers, house } = network;
  const envelope = envelopeFaces(scene);
  const radiators = radiatorFaces(scene);
  return (k, side) => {
    const id = slot(k, SIDES.indexOf(side));
    const other = barriers.neighbour(k, side);
    const height = ceilingFt(house, grid.cells[k]?.level ?? 0);
    const u = (envelope.ua[id] ?? 0) / (PLAN_CELL_FT * height);
    const [through, beyondF] =
      u > 0 || other < 0 ? [u, envelope.beyondF[id]] : [PARTITION_U, air[other]];
    const wallF = face(air[k] ?? 0, through, beyondF ?? 0);
    const radiator = radiators.get(id);
    if (!radiator) return wallF;
    // It hides as much of the wall behind it as it is tall.
    const hidden = Math.min(1, radiator.heightFt / height);
    return hidden * radiator.f + (1 - hidden) * wallF;
  };
}

function wallFaces(scene: Scene): Pick<Surroundings, 'opensTo' | 'faceF'> {
  const { grid, barriers } = scene.network;
  const doorways = openDoorways(scene);
  const read = faceReader(scene);
  const opensTo = new Int32Array(grid.cells.length * SIDES.length).fill(-1);
  const faceF = new Float64Array(opensTo.length);
  for (const k of grid.cells.keys())
    for (const [s, side] of SIDES.entries()) {
      const other = barriers.neighbour(k, side);
      if (barriers.barrier(k, side) === 'open' || doorways.has(`${k}>${other}`))
        opensTo[slot(k, s)] = other;
      else faceF[slot(k, s)] = read(k, side);
    }
  return { opensTo, faceF };
}

/** Ceilings and floors: the storey beyond, the roof, or a warm floor. */
function levelFaces({
  network,
  paths,
  state,
  air,
  warm,
}: Scene): Pick<Surroundings, 'above' | 'below'> {
  const { grid } = network;
  const roofU = new Map(
    [...grid.cellsOf].map(([area, cells]) => {
      const ua = paths
        .filter((p) => p.area === area && p.part === 'ceiling')
        .reduce((sum, p) => sum + p.ua, 0);
      return [area, ua / (cells.length * PLAN_CELL_FT ** 2)];
    }),
  );
  const nextTo = (k: number, step: 1 | -1) => {
    const cell = grid.cells[k];
    const level = cell && grid.levels[grid.levels.indexOf(cell.level) + step];
    return cell && level !== undefined ? grid.at(level, cell.i, cell.j) : -1;
  };
  const above = air.map((f, k) => {
    const up = nextTo(k, 1);
    return up >= 0
      ? face(f, FLOOR_U, air[up] ?? 0)
      : face(f, roofU.get(grid.cells[k]?.area ?? '') ?? 0, state.climate.outdoorF);
  });
  const below = air.map((f, k) => {
    const heated = warm.floors.find(
      (floor) => floor.area === grid.cells[k]?.area && onPanel(grid, k, floor.panels),
    );
    if (heated) return heated.f;
    const down = nextTo(k, -1);
    return down >= 0 ? face(f, FLOOR_U, air[down] ?? 0) : f;
  });
  return { above, below };
}

export const surroundings = (scene: Scene): Surroundings => ({
  ...wallFaces(scene),
  ...levelFaces(scene),
});
