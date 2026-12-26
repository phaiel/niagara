import type { Sunlight } from '../sun/sunlight.ts';
import { settledPieces } from './slab.ts';
import type { World } from './world.ts';

/**
 * Everything that changes while the house runs, and nothing else. It is plain data: saved, loaded and carried on with,
 * it gives the same future. Lists follow the world's own order.
 */
export type State = {
  minute: number;
  outdoorF: number;
  /** Btu/h through the glass into each area; how much warmer the sun makes each slab's outer face, °F. */
  sun: { rooms: number[]; outerF: number[] };
  /** Areas. */
  rooms: number[];
  /** The pieces of every slab. */
  slabs: number[][];
  emitters: number[];
  /** Boiler, separator and mains, mixed. */
  waterF: number;
  controls: { sensedF: number; setpointF: number; calling: boolean; open: boolean }[];
  /** `overFMin`: degrees over the target, added up by the minute. */
  burner: { on: boolean; btuh: number; overFMin: number };
  circuits: { supplyF: number; btuh: number; gpm: number }[];
  /** Running totals, as meters keep them. */
  meters: {
    burnerBtu: number;
    gainsBtu: number;
    lostBtu: number;
    burnerHours: number;
    starts: number;
  };
};

/** What the house does not decide for itself. Simulation, a what-if and a replay differ only in this. */
export type Inputs = {
  outdoorF: (minute: number) => number;
  sunlight: (minute: number) => Sunlight;
  setpointF: (area: string, minute: number) => number;
  shut: ReadonlySet<string>;
  /** Whether an area's zone valve stood open, where that was recorded. Null leaves it to the thermostat. */
  valveOpen: (area: string, minute: number) => boolean | null;
  /** The water a circuit was sent, where that was recorded. Null leaves it to the boiler and the weather. */
  supplyF: (circuit: string, minute: number) => number | null;
  /** A temperature to hold an area at, for walls to take up a past that was recorded. Null lets it be. */
  roomF: (area: string, minute: number) => number | null;
};

/** The house at rest at `minute`, every area and every wall already where steady weather would put them. */
export function startOf(
  world: World,
  inputs: Inputs,
  settled: ReadonlyMap<string, number>,
  minute = 0,
): State {
  const outdoorF = inputs.outdoorF(minute);
  const rooms = world.house.areas.map((a) => settled.get(a.id) ?? world.house.site.indoorF);
  const waterF = world.house.site.indoorF;
  const at = [...rooms, waterF, outdoorF, world.house.site.groundF];
  const roomF = (room: number) => rooms[room] ?? outdoorF;
  return {
    minute,
    outdoorF,
    sun: { rooms: rooms.map(() => 0), outerF: world.fabric.slabs.map(() => 0) },
    rooms,
    slabs: world.fabric.slabs.map((s) => settledPieces(s, at[s.from] ?? 0, at[s.to] ?? 0)),
    emitters: world.emitters.map((e) => roomF(e.room)),
    waterF,
    controls: world.controls.map(({ area, room }) => ({
      sensedF: roomF(room),
      setpointF: inputs.setpointF(area, minute),
      calling: false,
      open: false,
    })),
    burner: { on: false, btuh: 0, overFMin: 0 },
    circuits: world.circuits.map(() => ({ supplyF: waterF, btuh: 0, gpm: 0 })),
    meters: { burnerBtu: 0, gainsBtu: 0, lostBtu: 0, burnerHours: 0, starts: 0 },
  };
}
