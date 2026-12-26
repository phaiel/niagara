import type { PlanGrid } from '../plan/grid.ts';
import { PLAN_CELL_FT } from '../settings.ts';
import { SIDES, type Surroundings, slot } from './faces.ts';
import { COMFORT } from './settings.ts';

const [RIGHT, BACK, LEFT, FRONT] = SIDES.map((_, i) => i) as [number, number, number, number];

/** Follows one line of sight cell by cell to the first face it meets. */
function faceAlong({ opensTo, faceF }: Surroundings, from: number, angle: number): number {
  const [dx, dd] = [Math.cos(angle), Math.sin(angle)];
  const [sideX, sideD] = [dx > 0 ? RIGHT : LEFT, dd > 0 ? BACK : FRONT];
  const [stepX, stepD] = [1 / Math.abs(dx), 1 / Math.abs(dd)];
  let [nextX, nextD] = [stepX / 2, stepD / 2];
  let here = from;
  for (;;) {
    const crossX = nextX < nextD;
    const id = slot(here, crossX ? sideX : sideD);
    const beyond = opensTo[id] ?? -1;
    if (beyond < 0) return faceF[id] ?? 0;
    here = beyond;
    if (crossX) nextX += stepX;
    else nextD += stepD;
  }
}

/** The average face a spot sees around it, looking level in every direction. */
export function viewAround(scene: Surroundings, cells: number): Float64Array {
  const turn = (2 * Math.PI) / COMFORT.sightRays;
  const angles = Array.from({ length: COMFORT.sightRays }, (_, n) => (n + 1 / 2) * turn);
  return new Float64Array(cells).map(
    (_, k) => angles.reduce((sum, angle) => sum + faceAlong(scene, k, angle), 0) / angles.length,
  );
}

/** Offsets and weights of a surface `reach` feet away: it fills the view as (reach² + r²)⁻², a bell around the spot. */
function bell(reach: number): [di: number, dj: number, weight: number][] {
  const far = Math.ceil((2 * reach) / PLAN_CELL_FT);
  const SAMPLES_PER_REACH = 4;
  const skip = Math.max(1, Math.round(reach / PLAN_CELL_FT / SAMPLES_PER_REACH));
  const steps = Array.from({ length: Math.floor((2 * far) / skip) + 1 }, (_, n) => n * skip - far);
  return steps
    .flatMap((j) => steps.map((i) => [i, j, (i * i + j * j) * PLAN_CELL_FT ** 2] as const))
    .filter(([, , r2]) => r2 <= (far * PLAN_CELL_FT) ** 2)
    .map(([i, j, r2]) => [i, j, 1 / (reach * reach + r2) ** 2]);
}

/** The average ceiling or floor a spot sees, within its own area. */
export function viewOfLevel(grid: PlanGrid, faces: Float64Array, reach: number): Float64Array {
  const offsets = bell(reach);
  return faces.map((_, k) => {
    const cell = grid.cells[k];
    if (!cell) return 0;
    let [sum, weight] = [0, 0];
    for (const [di, dj, w] of offsets) {
      const other = grid.at(cell.level, cell.i + di, cell.j + dj);
      if (other < 0 || grid.cells[other]?.area !== cell.area) continue;
      sum += w * (faces[other] ?? 0);
      weight += w;
    }
    return sum / weight;
  });
}
