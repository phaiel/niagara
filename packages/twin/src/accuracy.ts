import type { Accuracy } from '@niagara/telemetry';
import type { Misses } from './rehearse.ts';
import { BETTER_BY, TOLERANCE } from './settings.ts';

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
export const rootMeanSquare = (values: number[]) => Math.sqrt(mean(values.map((v) => v * v)));

/** Each miss of a heat meter as a share of what that meter usually shows. */
export function heatShares(misses: Misses): Map<string, number[]> {
  return new Map(
    [...misses.heat]
      .filter(([, seen]) => seen.length > 0)
      .map(([name, seen]) => {
        const usual = mean(seen.map(({ btu }) => btu));
        return [name, seen.map(({ off }) => (usual > 0 ? off / usual : 0))];
      }),
  );
}

/** Null when nothing was compared, so there is nothing to say. */
export function accuracyOf(misses: Misses): Accuracy | null {
  const rooms = [...misses.rooms.values()].flat();
  const heat = [...heatShares(misses).values()].flat();
  if (!rooms.length) return null;
  return { roomsF: rootMeanSquare(rooms), heat: heat.length ? rootMeanSquare(heat) : null };
}

/** One number to judge by. Rooms alone, or rooms and heat evenly. */
function distance({ roomsF, heat }: Accuracy): number {
  const rooms = (roomsF / TOLERANCE.roomsF) ** 2;
  return heat === null ? rooms : (rooms + (heat / TOLERANCE.heat) ** 2) / 2;
}

/** Whether a new tuning earns its place. A tie goes to the one in use. */
export const clearlyBetter = (candidate: Accuracy, current: Accuracy) =>
  distance(candidate) < (1 - BETTER_BY) * distance(current);
