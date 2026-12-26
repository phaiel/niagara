import { FULL_TURN, PERCENT, RIGHT_ANGLE } from '@niagara/basics';
// What stands between the sun and each window and wall: the house itself and its neighbours. Ray-cast once from the 3D
// model by `python -m niagara_analytics shade` and stored in results/.
import stored from '../../results/shade.json' with { type: 'json' };
import type { SunPosition } from './position.ts';

/** `sky`: the share it sees of the sky in front of it. `sunlit`: percent in the sun, by the sun's altitude, then azimuth. */
export type Shade = { sky: number; sunlit: number[][] };
type Stored = {
  /** The bearing of the front, and each surface as it was described, when this was worked out. */
  faces: number;
  surfaces: Record<string, { shade: number; of: (string | number)[] }>;
  shades: Shade[];
};

export const STORED: Record<string, Stored> = stored;
const OPEN: Shade = { sky: 1, sunlit: [[PERCENT]] };

/** Nothing stands in the way of a surface that was never ray-cast. */
export function shadeOf(houseId: string, surface: string): Shade {
  const house = STORED[houseId];
  return house?.shades[house.surfaces[surface]?.shade ?? -1] ?? OPEN;
}

/** The share of a surface that is in the sun, between the four sun positions nearest this one. */
export function sunlitShare({ sunlit }: Shade, { altitude, azimuth }: SunPosition): number {
  const columns = sunlit[0]?.length ?? 1;
  // Positions stand for the middle of their cell.
  const up = Math.min(
    sunlit.length - 1,
    Math.max(0, (altitude / RIGHT_ANGLE) * sunlit.length - 1 / 2),
  );
  const round = (azimuth / FULL_TURN) * columns - 1 / 2 + columns;
  const [row, column] = [Math.floor(up), Math.floor(round)];
  const [rowPart, columnPart] = [up - row, round - column];
  const at = (r: number, c: number) => sunlit[r]?.[c % columns] ?? 0;
  const across = (r: number) => at(r, column) * (1 - columnPart) + at(r, column + 1) * columnPart;
  const share = rowPart ? across(row) * (1 - rowPart) + across(row + 1) * rowPart : across(row);
  return share / PERCENT;
}
