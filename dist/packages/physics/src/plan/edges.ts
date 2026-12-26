import type { Side } from '@niagara/house';
import { PLAN_CELL_FT } from '../settings.ts';
import type { PlanGrid } from './grid.ts';

const OPPOSITE: Record<Side, Side> = { front: 'back', back: 'front', left: 'right', right: 'left' };
export const opposite = (side: Side): Side => OPPOSITE[side];

/** The outermost cell of an area on one side, for each line of cells that runs into that side. */
function rim(grid: PlanGrid, area: string, side: Side): Map<number, number> {
  const alongX = side === 'front' || side === 'back';
  const outward = side === 'back' || side === 'right' ? 1 : -1;
  const best = new Map<number, { k: number; reach: number }>();
  for (const k of grid.cellsOf.get(area) ?? []) {
    const cell = grid.cells[k];
    if (!cell) continue;
    const [line, depth] = alongX ? [cell.i, cell.j] : [cell.j, cell.i];
    const reach = depth * outward;
    if (reach > (best.get(line)?.reach ?? Number.NEGATIVE_INFINITY)) best.set(line, { k, reach });
  }
  return new Map([...best].map(([line, { k }]) => [line, k]));
}

/**
 * The cells of an area along a stretch of one of its sides. A stretch that misses every cell, because a wall runs past
 * the area's corner, takes the nearest one.
 */
export function edgeCells(grid: PlanGrid, area: string, side: Side, span: [number, number]) {
  const start = side === 'front' || side === 'back' ? grid.origin[0] : grid.origin[1];
  const middle = (line: number) => start + (line + 1 / 2) * PLAN_CELL_FT;
  const lines = [...rim(grid, area, side)];
  const inside = lines.filter(([line]) => middle(line) >= span[0] && middle(line) <= span[1]);
  if (inside.length) return inside.map(([, k]) => k);

  const target = (span[0] + span[1]) / 2;
  const nearest = lines.reduce((a, b) =>
    Math.abs(middle(a[0]) - target) <= Math.abs(middle(b[0]) - target) ? a : b,
  );
  return [nearest[1]];
}
