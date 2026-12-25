import type { Door, House, Point, Side } from '@niagara/house';
import { PLAN_CELL_FT } from '../settings.ts';
import { centreOf, type PlanGrid, STEP } from './grid.ts';

/** What stands between a cell and its neighbour. */
export type Barrier = 'open' | 'wall' | 'edge';

export type PlanBarriers = {
  neighbour: (k: number, side: Side) => number;
  barrier: (k: number, side: Side) => Barrier;
};

type Segment = { level: number; from: Point; to: Point };

const between = (value: number, a: number, b: number) =>
  value > Math.min(a, b) && value < Math.max(a, b);

/** Whether a wall drawn along the plan's axes passes between two neighbouring cells. */
function separates({ from, to }: Segment, a: Point, b: Point): boolean {
  const alongX = from[1] === to[1];
  return alongX
    ? between(from[1], a[1], b[1]) && between(a[0], from[0], to[0])
    : between(from[0], a[0], b[0]) && between(a[1], from[1], to[1]);
}

const innerWalls = (house: House): Segment[] =>
  house.areas.flatMap(({ outline, drawing }) =>
    outline ? drawing.walls.map(([from, to]) => ({ level: outline.level, from, to })) : [],
  );

/** Areas meet at walls; inside an area only its own stubs of wall stand in the way. Doors are handled on their own. */
export function planBarriers(house: House, grid: PlanGrid): PlanBarriers {
  const stubs = innerWalls(house);
  const neighbour = (k: number, side: Side) => {
    const cell = grid.cells[k];
    const [di, dj] = STEP[side];
    return cell ? grid.at(cell.level, cell.i + di, cell.j + dj) : -1;
  };
  const barrier = (k: number, side: Side): Barrier => {
    const [a, b] = [grid.cells[k], grid.cells[neighbour(k, side)]];
    if (!(a && b)) return 'edge';
    if (a.area !== b.area) return 'wall';
    const [from, to] = [centreOf(grid, a), centreOf(grid, b)];
    return stubs.some((s) => s.level === a.level && separates(s, from, to)) ? 'wall' : 'open';
  };
  return { neighbour, barrier };
}

/** The cells face to face across a doorway: first area's side, then the second's. */
export function doorCells(grid: PlanGrid, door: Door): [first: number[], second: number[]] {
  const [[x0, d0], [x1, d1]] = door.line;
  const acrossX = x0 === x1;
  const sides: Side[] = acrossX ? ['left', 'right'] : ['front', 'back'];
  const near = (centre: Point) =>
    acrossX
      ? between(centre[1], d0, d1) && Math.abs(centre[0] - x0) < 2 * PLAN_CELL_FT
      : between(centre[0], x0, x1) && Math.abs(centre[1] - d0) < 2 * PLAN_CELL_FT;

  const pairs = (grid.cellsOf.get(door.between[0]) ?? [])
    .filter((k) => grid.cells[k]?.level === door.level && near(centreOf(grid, grid.cells[k])))
    .flatMap((k) => sides.map((side) => [k, step(grid, k, side)] as const))
    .filter(([, other]) => grid.cells[other]?.area === door.between[1]);
  if (!pairs.length) throw new Error(`No wall between ${door.between.join(' and ')} at that door`);
  return [pairs.map(([k]) => k), pairs.map(([, other]) => other)];
}

function step(grid: PlanGrid, k: number, side: Side): number {
  const cell = grid.cells[k];
  const [di, dj] = STEP[side];
  return cell ? grid.at(cell.level, cell.i + di, cell.j + dj) : -1;
}
