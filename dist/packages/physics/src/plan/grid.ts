import type { House, Point, Rect, Side } from '@niagara/house';
import { PLAN_CELL_FT } from '../settings.ts';

export type Cell = { level: number; i: number; j: number; area: string };

/** The plan as half-foot cells over every floor. A cell's number is its place in `cells`. */
export type PlanGrid = {
  origin: Point;
  columns: number;
  rows: number;
  levels: number[];
  cells: Cell[];
  cellsOf: ReadonlyMap<string, number[]>;
  /** The cell at a place, or -1. */
  at: (level: number, i: number, j: number) => number;
};

/** The step from a cell to its neighbour on each side. */
export const STEP: Record<Side, readonly [di: number, dj: number]> = {
  right: [1, 0],
  back: [0, 1],
  left: [-1, 0],
  front: [0, -1],
};

const centre = (origin: Point, i: number, j: number): Point => [
  origin[0] + (i + 1 / 2) * PLAN_CELL_FT,
  origin[1] + (j + 1 / 2) * PLAN_CELL_FT,
];

/** The middle of a cell on the plan. */
export const centreOf = (grid: PlanGrid, { i, j }: Pick<Cell, 'i' | 'j'>): Point =>
  centre(grid.origin, i, j);

export const within = ([x, d]: Point, [x0, d0, x1, d1]: Rect) =>
  x >= x0 && x < x1 && d >= d0 && d < d1;

type Placed = { area: string; level: number; rect: Rect };

const outlines = (house: House): Placed[] =>
  house.areas.flatMap(({ id, outline }) =>
    outline ? outline.rects.map((rect) => ({ area: id, level: outline.level, rect })) : [],
  );

/** Every cell of the bounding box that an area covers, row by row through all the floors: that order keeps neighbours
 * close together and the solver's band narrow. */
function* coveredCells(placed: Placed[], frame: Omit<PlanGrid, 'cells' | 'cellsOf' | 'at'>) {
  for (let j = 0; j < frame.rows; j++)
    for (const level of frame.levels)
      for (let i = 0; i < frame.columns; i++) {
        const middle = centre(frame.origin, i, j);
        const found = placed.find((p) => p.level === level && within(middle, p.rect));
        if (found) yield { level, i, j, area: found.area };
      }
}

export function planGrid(house: House): PlanGrid {
  const placed = outlines(house);
  const rects = placed.map((p) => p.rect);
  const origin: Point = [
    Math.min(...rects.map(([x0]) => x0)),
    Math.min(...rects.map(([, d0]) => d0)),
  ];
  const frame = {
    origin,
    columns: Math.round((Math.max(...rects.map(([, , x1]) => x1)) - origin[0]) / PLAN_CELL_FT),
    rows: Math.round((Math.max(...rects.map(([, , , d1]) => d1)) - origin[1]) / PLAN_CELL_FT),
    levels: house.floors.map((f) => f.level).sort((a, b) => a - b),
  };
  const cells = [...coveredCells(placed, frame)];
  const cellsOf = new Map<string, number[]>(placed.map((p) => [p.area, []]));
  const index = new Map(
    frame.levels.map((level) => [level, new Int32Array(frame.rows * frame.columns).fill(-1)]),
  );
  for (const [k, cell] of cells.entries()) {
    cellsOf.get(cell.area)?.push(k);
    index
      .get(cell.level)
      ?.fill(k, cell.j * frame.columns + cell.i, cell.j * frame.columns + cell.i + 1);
  }
  const at = (level: number, i: number, j: number) =>
    i < 0 || i >= frame.columns ? -1 : (index.get(level)?.[j * frame.columns + i] ?? -1);
  return { ...frame, cells, cellsOf, at };
}
