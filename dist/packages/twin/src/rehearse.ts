import { MINUTES_PER_DAY, MINUTES_PER_HOUR } from '@niagara/basics';
import {
  type HeatModel,
  houseNow,
  type Inputs,
  runTo,
  type State,
  startOf,
  type World,
  worldOf,
} from '@niagara/physics';
import type { HeatSeen } from './heatSeen.ts';
import type { Replay } from './replay.ts';
import { COMPARE_EVERY_MIN, LEAD_DAYS } from './settings.ts';

// Runs a model through recorded days and says how far off it was.

/** How far off, one number per comparison, oldest first. Each list is one thing measured: a room, or a heat meter. */
export type Misses = {
  rooms: Map<string, number[]>;
  heat: Map<string, { off: number; btu: number }[]>;
};

/** The meter that counts all the boiler burns. */
const GAS = 'gas';

/** Days in a row that can be used, the first and last of them included. */
type Stretch = { first: number; last: number };

/** The days a model can be compared on: usable, with usable days before them to get up to speed in. */
export const comparableDays = ({ usable }: Replay): number[] =>
  usable.flatMap((_, day) => {
    const lead = usable.slice(Math.max(0, day - LEAD_DAYS), day + 1);
    return lead.length > LEAD_DAYS && lead.every(Boolean) ? [day] : [];
  });

/** The fewest runs that cover these days. */
function stretchesOf(days: number[]): Stretch[] {
  const stretches: Stretch[] = [];
  for (const day of days) {
    const open = stretches.at(-1);
    if (open && day - open.last <= LEAD_DAYS + 1) open.last = day;
    else stretches.push({ first: day, last: day });
  }
  return stretches;
}

/** The house at the start of a run: each thermostat's room as read, and everything else settled around them. */
function startAt(model: HeatModel, world: World, replay: Replay, minute: number): State {
  const { inputs, rooms } = replay;
  const readings = rooms.map(({ area, track }) => ({
    area,
    temperatureF: track.values[minute] ?? model.house.site.indoorF,
    heating: false,
  }));
  const hours = Array.from(
    { length: MINUTES_PER_DAY / MINUTES_PER_HOUR },
    (_, i) => minute + i * MINUTES_PER_HOUR,
  );
  const outdoorF = hours.reduce((sum, m) => sum + inputs.outdoorF(m), 0) / hours.length;
  const climate = { outdoorF, groundF: model.house.site.groundF };
  const settled = houseNow(model, readings, climate, inputs.shut).temperatures;
  return startOf(world, inputs, settled, minute);
}

/**
 * What a run is given. Before the first day compared, each room is held where it was read, so that the walls start that
 * day as full of heat as the house's own were.
 */
function inputsUntil(replay: Replay, minute: number): Inputs {
  const tracks = new Map(replay.rooms.map(({ area, track }) => [area, track]));
  return {
    ...replay.inputs,
    roomF: (area, now) => {
      const track = now < minute ? tracks.get(area) : undefined;
      return track?.known[now] ? (track.values[now] ?? null) : null;
    },
  };
}

/** Adds up a run's heat the way the meters did, and closes each stretch as it ends. */
function heatMeter(world: World, seen: HeatSeen[], misses: Misses) {
  const running = seen.map((heat) => ({ ...heat, made: 0 }));
  const close = ({ circuit, btu, made }: (typeof running)[number]) => {
    const name = circuit === null ? GAS : (world.circuits[circuit]?.id ?? GAS);
    misses.heat.get(name)?.push({ off: made - btu, btu });
  };
  return ({ minute, circuits }: State, burnedBtu: number) => {
    for (const run of running.filter(({ from, to }) => from < minute && minute <= to)) {
      const given = run.circuit === null ? undefined : circuits[run.circuit];
      run.made += given ? given.btuh * world.stepH : burnedBtu;
      if (minute === run.to) close(run);
    }
  };
}

function compareRooms(world: World, replay: Replay, state: State, misses: Misses) {
  const minute = Math.min(state.minute, replay.days * MINUTES_PER_DAY - 1);
  for (const { area, track } of replay.rooms) {
    if (!track.known[minute]) continue;
    const control = state.controls[world.controls.findIndex((c) => c.area === area)];
    if (control) misses.rooms.get(area)?.push(control.sensedF - (track.values[minute] ?? 0));
  }
}

/** Runs a model through these days, as far as `comparableDays` allows them. */
export function rehearse(model: HeatModel, replay: Replay, days: number[]): Misses {
  const world = worldOf(model);
  const wanted = new Set(days);
  const dayOf = (minute: number) => Math.floor((minute - 1) / MINUTES_PER_DAY);
  const names = [...world.circuits.map((c) => c.id), GAS];
  const misses: Misses = {
    rooms: new Map(replay.rooms.map(({ area }) => [area, []])),
    heat: new Map(names.map((name) => [name, []])),
  };
  const meter = heatMeter(
    world,
    replay.heat.filter(({ to }) => wanted.has(dayOf(to))),
    misses,
  );
  for (const { first, last } of stretchesOf(days)) {
    const start = startAt(model, world, replay, (first - LEAD_DAYS) * MINUTES_PER_DAY);
    let burned = start.meters.burnerBtu;
    runTo(world, start, inputsUntil(replay, first * MINUTES_PER_DAY), {
      minute: (last + 1) * MINUTES_PER_DAY,
      see: (state) => {
        meter(state, state.meters.burnerBtu - burned);
        burned = state.meters.burnerBtu;
        const due = state.minute % COMPARE_EVERY_MIN === 0 && wanted.has(dayOf(state.minute));
        if (due) compareRooms(world, replay, state, misses);
      },
    });
  }
  return misses;
}
