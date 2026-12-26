import { MINUTES_PER_DAY, MS_PER_MINUTE } from '@niagara/basics';
import type { Area, Circuit, House } from '@niagara/house';
import { type Inputs, sunlightAt, usuallyShut } from '@niagara/physics';
import {
  areaSignals,
  BOILER,
  circuitSignals,
  signalsOf,
  valveSignal,
  WEATHER,
} from '@niagara/telemetry';
import { type HeatSeen, heatSeen } from './heatSeen.ts';
import { knownShare, preferring, type Recording, type Track, trackOf } from './recording.ts';
import { KNOWN_SHARE, MIN_FLOW_GPM } from './settings.ts';

// Turns what a house reported into what the loop asks for. What the house decided for itself, its valves and its water,
// is given to the loop as recorded; what the loop then has to get right is the rooms and the heat.

export type Replay = {
  startMs: number;
  days: number;
  inputs: Inputs;
  /** What each thermostat read, to hold the loop to. */
  rooms: { area: string; track: Track }[];
  heat: HeatSeen[];
  /** By day: whether all that drives the house was known. */
  usable: boolean[];
};

type Read = (signal: string) => Track | null;

/** Whether each minute had any of these open; known when every one of them was. */
function anyOpen(tracks: (Track | null)[]): Track | null {
  const all = tracks.filter((t) => t !== null);
  const [first, ...rest] = all;
  if (!first || all.length < tracks.length) return null;
  return rest.reduce(
    (sum, track) => ({
      values: sum.values.map((v, i) => Math.max(v, track.values[i] ?? 0)),
      known: sum.known.map((k, i) => k & (track.known[i] ?? 0)),
    }),
    first,
  );
}

/** What opened an area's valves: the valves' own word, or the thermostat's while they say nothing. */
function driveOf({ id, thermostat }: Area, read: Read) {
  const ids = areaSignals(id);
  const valves = (thermostat?.valves ?? []).map((v) => read(valveSignal(v.id)));
  return { open: preferring(anyOpen(valves), read(ids.call)), setpoint: read(ids.setpoint) };
}

/** The water a circuit was sent: its meter while it flows, else the boiler's supply if nothing mixes it down. */
function supplyOf({ id, mixing }: Circuit, read: Read): Track | null {
  const ids = circuitSignals(id);
  const [supply, flow] = [read(ids.supply), read(ids.flow)];
  const boiler = mixing ? null : read(BOILER.supply);
  const flowing = supply && {
    ...supply,
    known: supply.known.map((k, i) => (!flow || (flow.values[i] ?? 0) > MIN_FLOW_GPM ? k : 0)),
  };
  return preferring(flowing, boiler);
}

const at = (track: Track | null, minute: number): number | null =>
  track?.known[minute] ? (track.values[minute] ?? null) : null;
/** The best value there is, known or not. */
const best = (track: Track | null, minute: number, otherwise: number): number =>
  track?.values[Math.min(minute, track.values.length - 1)] ?? otherwise;

/**
 * The average of some tracks. An emitter that no known thermostat runs is taken to run when most of the others do, so that
 * nothing in a replay is left for the loop to decide.
 */
function averageOf(tracks: (Track | null)[]): Track | null {
  const all = tracks.filter((t) => t !== null);
  const [first] = all;
  if (!first) return null;
  return {
    values: first.values.map(
      (_, i) => all.reduce((sum, t) => sum + (t.values[i] ?? 0), 0) / all.length,
    ),
    known: first.known,
  };
}

function reader(house: House, recording: Recording): Read {
  const steps = new Set(house.areas.map(({ id }) => areaSignals(id).setpoint));
  const signals = new Map(signalsOf(house).map((s) => [s.id, s]));
  return (signal) => {
    const known = signals.get(signal);
    if (!known) throw new Error(`${house.id} has no signal called ${signal}`);
    const between = known.unit === null || steps.has(signal) ? 'stays' : 'moves';
    return trackOf(recording, { signal, everySeconds: known.everySeconds, between });
  };
}

export function replayOf(house: House, recording: Recording): Replay {
  const read = reader(house, recording);
  const { startMs, days } = recording;
  const { site } = house;
  const outdoor = preferring(read(BOILER.outdoor), read(WEATHER.outdoor));
  const sun = { direct: read(WEATHER.sunDirect), diffuse: read(WEATHER.sunDiffuse) };
  const controlled = house.areas.filter((a) => a.thermostat);
  const drives = new Map(controlled.map((area) => [area.id, driveOf(area, read)]));
  const supplies = new Map(house.plant.circuits.map((c) => [c.id, supplyOf(c, read)]));

  const usual = {
    open: averageOf([...drives.values()].map(({ open }) => open)),
    setpoint: averageOf([...drives.values()].map(({ setpoint }) => setpoint)),
  };

  const needed = [
    outdoor,
    sun.direct,
    sun.diffuse,
    ...[...drives.values()].map(({ open, setpoint }) => preferring(open, setpoint)),
  ];
  const usable = Array.from({ length: days }, (_, day) => {
    const [from, to] = [day * MINUTES_PER_DAY, (day + 1) * MINUTES_PER_DAY];
    return needed.every((track) => knownShare(track, from, to) >= KNOWN_SHARE);
  });

  return {
    startMs,
    days,
    usable,
    heat: heatSeen(house, recording, read),
    rooms: controlled.flatMap(({ id }) => {
      const track = read(areaSignals(id).temperature);
      return track ? [{ area: id, track }] : [];
    }),
    inputs: {
      shut: usuallyShut(house),
      outdoorF: (minute) => best(outdoor, minute, site.groundF),
      setpointF: (area, minute) => best((drives.get(area) ?? usual).setpoint, minute, site.indoorF),
      valveOpen: (area, minute) => {
        const open = at((drives.get(area) ?? usual).open, minute);
        return open === null ? null : open > 1 / 2;
      },
      roomF: () => null,
      supplyF: (circuit, minute) => at(supplies.get(circuit) ?? null, minute),
      sunlight: (minute) =>
        sunlightAt(site, startMs + minute * MS_PER_MINUTE, {
          directWm2: best(sun.direct, minute, 0),
          diffuseWm2: best(sun.diffuse, minute, 0),
        }),
    },
  };
}
