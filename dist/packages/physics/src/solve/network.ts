import { type Door, type House, OUTDOORS, type Side } from '@niagara/house';
import type { HeatPath, Part } from '../envelope/heatPaths.ts';
import { GROUND } from '../envelope/heatPaths.ts';
import { doorCells, type PlanBarriers, planBarriers } from '../plan/barriers.ts';
import { edgeCells, opposite } from '../plan/edges.ts';
import { type PlanGrid, planGrid } from '../plan/grid.ts';
import { ceilingFt } from '../plan/size.ts';
import { DOORWAY, FLOOR_U, MIXING, PARTITION_U, PLAN_CELL_FT } from '../settings.ts';
import { bandedSolver, type Link, type Solver } from './banded.ts';

/** Heat leaving one cell for somewhere off the plan. */
export type Leak = { cell: number; ua: number; part: Part };

/** An area off the plan, such as the basement: one temperature, touching many cells. */
export type Buffer = { id: string; outdoorUa: number; groundUa: number; contacts: Leak[] };

/** Air trading places through an opening. `rises` marks a stairwell, where warm air only goes up. */
export type Doorway = {
  id: string;
  between: [string, string];
  cells: [number[], number[]];
  strength: number;
  rises: boolean;
};

export type Network = {
  house: House;
  grid: PlanGrid;
  barriers: PlanBarriers;
  links: Link[];
  outdoors: Leak[];
  buffers: Buffer[];
  doorways: Doorway[];
  /** Temperature rise everywhere for heat put in anywhere, with every buffer and the outdoors held at zero. */
  solve: Solver;
};

export const doorId = (between: readonly [string, string]) => between.join('~');

/** Which cells one heat path leaves from. */
const cellsOn = (grid: PlanGrid, path: HeatPath) =>
  path.place
    ? edgeCells(grid, path.area, path.place.side, path.place.span)
    : (grid.cellsOf.get(path.area) ?? []);

const spread = (grid: PlanGrid, path: HeatPath): Leak[] => {
  const cells = cellsOn(grid, path);
  return cells.map((cell) => ({ cell, ua: path.ua / cells.length, part: path.part }));
};

/**
 * Cells beside and above each other inside the house. Two areas with an envelope wall between them, such as the living
 * room and the sunroom, are left to that wall.
 */
function insideLinks(
  { house, grid, barriers }: Pick<Network, 'house' | 'grid' | 'barriers'>,
  walledOff: ReadonlySet<string>,
): Link[] {
  const conductance = (k: number, other: number, side: Side) => {
    const [a, b] = [grid.cells[k], grid.cells[other]];
    if (!(a && b) || walledOff.has(doorId([a.area, b.area]))) return 0;
    if (barriers.barrier(k, side) === 'open') return MIXING;
    return PARTITION_U * ceilingFt(house, a.level) * PLAN_CELL_FT;
  };
  const besides = grid.cells.flatMap((_, k) =>
    (['right', 'back'] as const).flatMap((side): Link[] => {
      const other = barriers.neighbour(k, side);
      return other < 0 ? [] : [[k, other, conductance(k, other, side)]];
    }),
  );
  const above = grid.cells.flatMap((cell, k): Link[] => {
    const next = grid.levels[grid.levels.indexOf(cell.level) + 1];
    const other = next === undefined ? -1 : grid.at(next, cell.i, cell.j);
    return other < 0 ? [] : [[k, other, FLOOR_U * PLAN_CELL_FT ** 2]];
  });
  return [...besides, ...above];
}

/** A wall between two areas on the plan that is part of the envelope, such as the one to the sunroom. */
function linkAcross(grid: PlanGrid, path: HeatPath): Link[] {
  if (!path.place) throw new Error(`${path.area} meets ${path.beyond} without a wall`);
  const near = cellsOn(grid, path);
  const far = edgeCells(grid, path.beyond, opposite(path.place.side), path.place.span);
  return near.map((k, i) => [k, far[Math.min(i, far.length - 1)] ?? k, path.ua / near.length]);
}

function buffersOf(house: House, grid: PlanGrid, paths: HeatPath[]): Buffer[] {
  const ua = (from: string, to: string) =>
    paths.filter((p) => p.area === from && p.beyond === to).reduce((sum, p) => sum + p.ua, 0);
  return house.areas
    .filter((area) => !area.outline)
    .map(({ id }) => ({
      id,
      outdoorUa: ua(id, OUTDOORS),
      groundUa: ua(id, GROUND),
      contacts: paths.filter((p) => p.beyond === id).flatMap((p) => spread(grid, p)),
    }));
}

const strengthOf = (width: number) =>
  DOORWAY.airflow * DOORWAY.discharge * width * DOORWAY.heightFt * Math.sqrt(DOORWAY.heightFt);

const doorWidth = ({ line: [[x0, d0], [x1, d1]] }: Door) => Math.hypot(x1 - x0, d1 - d0);

function doorwaysOf(house: House, grid: PlanGrid): Doorway[] {
  const doors = house.doors.map((door) => ({
    id: doorId(door.between),
    between: door.between,
    cells: doorCells(grid, door),
    strength: strengthOf(doorWidth(door)),
    rises: false,
  }));
  const well = house.stairwell;
  if (!well) return doors;
  const pairs = (grid.cellsOf.get(well.to) ?? []).flatMap((top) => {
    const cell = grid.cells[top];
    const below = cell ? grid.at(cell.level - 1, cell.i, cell.j) : -1;
    return below < 0 ? [] : [[below, top] as const];
  });
  return [
    ...doors,
    {
      id: doorId([well.from, well.to]),
      between: [well.from, well.to],
      cells: [pairs.map(([below]) => below), pairs.map(([, top]) => top)],
      strength: strengthOf(well.width),
      rises: true,
    },
  ];
}

/** The house as one network of heat flows, factored and ready to solve. */
export function buildNetwork(house: House, paths: HeatPath[]): Network {
  const grid = planGrid(house);
  const barriers = planBarriers(house, grid);
  const onPlan = paths.filter((p) => grid.cellsOf.has(p.area));
  const outdoors = onPlan.filter((p) => p.beyond === OUTDOORS).flatMap((p) => spread(grid, p));
  const across = onPlan
    .filter((p) => grid.cellsOf.has(p.beyond))
    .flatMap((p) => linkAcross(grid, p));
  const walledOff = new Set(
    onPlan.flatMap((p) => [doorId([p.area, p.beyond]), doorId([p.beyond, p.area])]),
  );
  const links = [...insideLinks({ house, grid, barriers }, walledOff), ...across];
  const buffers = buffersOf(house, grid, paths);

  const losses = new Float64Array(grid.cells.length);
  for (const { cell, ua } of [...outdoors, ...buffers.flatMap((b) => b.contacts)])
    losses[cell] = (losses[cell] ?? 0) + ua;

  return {
    house,
    grid,
    barriers,
    links,
    outdoors,
    buffers,
    doorways: doorwaysOf(house, grid),
    solve: bandedSolver(links, losses),
  };
}
