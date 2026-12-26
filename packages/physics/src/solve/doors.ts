import { DOORWAY } from '../settings.ts';
import type { Doorway } from './network.ts';

/** Btu/h through a doorway, from the first area to the second. */
export type DoorFlow = { id: string; between: [string, string]; btuh: number };

/** A doorway while its flow is being found. The flow depends on the temperature drop, which depends on the flow. */
export type DoorState = {
  doorway: Doorway;
  shut: boolean;
  /** Current guess, first side over second. */
  dropF: number;
  dropOf: (field: Float64Array) => number;
};

/**
 * Btu/h·°F at the current drop. Warm air leaves at the top of an open doorway while cool air returns at the bottom, so
 * the flow grows with the drop to the power 1.5. In a stairwell, warm air that is already upstairs stays there.
 */
export function doorConductance({
  doorway,
  shut,
  dropF,
}: Pick<DoorState, 'doorway' | 'shut' | 'dropF'>): number {
  if (shut) return DOORWAY.shut;
  if (doorway.rises && dropF < 0) return 0;
  return doorway.strength * Math.sqrt(Math.abs(dropF));
}

/** Moves the guess halfway to what the last solve found, since the two pull against each other. Returns how far. */
export function nextDrop(door: DoorState, found: number): number {
  const next = (door.dropF + found) / 2;
  const moved = Math.abs(next - door.dropF);
  door.dropF = next;
  return moved;
}
