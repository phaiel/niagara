import type { Point, Rect, Side } from '@niagara/house';
import type { PlanBarriers } from '../plan/barriers.ts';
import { edgeCells } from '../plan/edges.ts';
import { centreOf, type PlanGrid, within } from '../plan/grid.ts';
import { SPREAD_SHARE } from '../settings.ts';

/** Where heat enters an area: radiators along its walls, warm floor, or the whole area when it gives neither. */
export type HeatSource = {
  radiators?: { side: Side; span: [number, number]; share: number }[];
  panels?: Rect[];
};

const SIDES: Side[] = ['front', 'back', 'left', 'right'];

/** A cell closed on every side is the thickness of a partition: no floor to warm and no place to stand. */
export const isInsideWall = ({ barrier }: PlanBarriers, k: number) =>
  SIDES.every((side) => barrier(k, side) !== 'open');

function pour(into: Float64Array, cells: number[], amount: number) {
  for (const k of cells) into[k] = (into[k] ?? 0) + amount / cells.length;
}

/** How one Btu/h of an area's heat lands on its cells. */
export function heatPattern(
  { grid, barriers }: { grid: PlanGrid; barriers: PlanBarriers },
  area: string,
  { radiators = [], panels = [] }: HeatSource,
): Float64Array {
  const pattern = new Float64Array(grid.cells.length);
  const all = grid.cellsOf.get(area) ?? [];
  const warm = panels.length
    ? all.filter((k) => onPanel(grid, k, panels) && !isInsideWall(barriers, k))
    : all;
  const total = radiators.reduce((sum, r) => sum + r.share, 0);
  const local = total > 0 ? 1 - SPREAD_SHARE : 0;
  pour(pattern, warm.length ? warm : all, 1 - local);
  for (const { side, span, share } of radiators)
    pour(pattern, edgeCells(grid, area, side, span), (local * share) / total);
  return pattern;
}

export const onPanel = (grid: PlanGrid, k: number, panels: Rect[]) => {
  const cell = grid.cells[k];
  return !!cell && panels.some((rect) => within(centreOf(grid, cell), rect));
};

export function nearestCell(grid: PlanGrid, area: string, [x, d]: Point): number {
  const away = (k: number) => {
    const cell = grid.cells[k];
    if (!cell) return Number.POSITIVE_INFINITY;
    const [cx, cd] = centreOf(grid, cell);
    return Math.hypot(cx - x, cd - d);
  };
  return (grid.cellsOf.get(area) ?? []).reduce((best, k) => (away(k) < away(best) ? k : best));
}
