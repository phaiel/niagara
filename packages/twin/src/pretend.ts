import {
  MINUTES_PER_DAY,
  MINUTES_PER_HOUR,
  MS_PER_MINUTE,
  SECONDS_PER_MINUTE,
} from '@niagara/basics';
// A house that does not exist, reporting the way a real one does. The tuner is tested on it because its traits are known.
import {
  coldestDay,
  type HeatModel,
  type Inputs,
  runTo,
  startOf,
  sunlightAt,
  usuallyShut,
  worldOf,
} from '@niagara/physics';
import { signalsOf, WEATHER } from '@niagara/telemetry';
import type { Recording, Samples } from './recording.ts';
import { sensed } from './sensed.ts';
import { LEAD_DAYS } from './settings.ts';

/** Sensors speak in tenths, and stray by about this much. */
const TENTHS = 10;
const NOISE_F = 0.15;

/** Mulberry32: the same numbers every time for the same seed. */
function randomly(seed: number) {
  const mix = { add: 0x6d2b79f5, first: 15, second: 7, odd: 61, last: 14, range: 0x1_0000_0000 };
  let state = seed;
  return () => {
    state = (state + mix.add) | 0;
    let t = Math.imul(state ^ (state >>> mix.first), 1 | state);
    t = (t + Math.imul(t ^ (t >>> mix.second), mix.odd | t)) ^ t;
    return ((t ^ (t >>> mix.last)) >>> 0) / mix.range;
  };
}

const WEATHER_OF = {
  meanF: 26,
  changeF: 10,
  dailyF: 5,
  directWm2: 750,
  clearDiffuse: 60,
  dullDiffuse: 130,
};
const NIGHT = { from: 22, to: 6, setbackF: 5 };

/** Weather that changes from day to day, some of it sunny, and thermostats turned down at night. */
export function pretendInputs({ house }: HeatModel, startMs: number, days: number, seed = 1) {
  const random = randomly(seed);
  const daily = Array.from({ length: days + 2 }, () => ({
    f: WEATHER_OF.meanF + WEATHER_OF.changeF * (2 * random() - 1),
    clear: random() < 1 / 2,
  }));
  const on = (minute: number) => daily[Math.floor(minute / MINUTES_PER_DAY)] ?? daily[0];
  const light = (minute: number) =>
    on(minute)?.clear
      ? { directWm2: WEATHER_OF.directWm2, diffuseWm2: WEATHER_OF.clearDiffuse }
      : { directWm2: 0, diffuseWm2: WEATHER_OF.dullDiffuse };
  const inputs: Inputs = {
    shut: usuallyShut(house),
    valveOpen: () => null,
    supplyF: () => null,
    roomF: () => null,
    outdoorF: (minute) => {
      const share = (minute % MINUTES_PER_DAY) / MINUTES_PER_DAY;
      const [today, next] = [on(minute)?.f ?? 0, on(minute + MINUTES_PER_DAY)?.f ?? 0];
      return today + (next - today) * share - WEATHER_OF.dailyF * Math.cos(2 * Math.PI * share);
    },
    setpointF: (_, minute) => {
      const hour = (minute % MINUTES_PER_DAY) / MINUTES_PER_HOUR;
      const night = hour >= NIGHT.from || hour < NIGHT.to;
      return house.site.indoorF - (night ? NIGHT.setbackF : 0);
    },
    sunlight: (minute) => sunlightAt(house.site, startMs + minute * MS_PER_MINUTE, light(minute)),
  };
  return { inputs, light };
}

type Pretend = { model: HeatModel; startMs: number; days: number; seed?: number };

/** What its sensors said: each signal as often as it reports, rounded and a little off. On/off points are exact. */
export function pretendRecording({ model, startMs, days, seed = 1 }: Pretend): Recording {
  const { house } = model;
  const world = worldOf(model);
  const { inputs, light } = pretendInputs(model, startMs, days + LEAD_DAYS, seed);
  const random = randomly(seed + 1);
  const signals = new Map(
    signalsOf(house).map((s, i) => {
      const every = s.everySeconds / SECONDS_PER_MINUTE;
      return [s.id, { every, turn: i % every, noisy: s.unit === '°F' }];
    }),
  );
  const samples = new Map<string, Samples>();
  const say = (signal: string, minute: number, value: number) => {
    const source = signals.get(signal);
    if (!source || minute % source.every !== source.turn) return;
    const noise = source.noisy
      ? NOISE_F * (random() + random() + random() - random() - random() - random())
      : 0;
    const said = source.noisy ? Math.round((value + noise) * TENTHS) / TENTHS : value;
    const list = samples.get(signal) ?? { at: [], values: [] };
    samples.set(signal, list);
    list.at.push(minute);
    list.values.push(said);
  };
  const climate = { outdoorF: inputs.outdoorF(0), groundF: house.site.groundF };
  const start = startOf(world, inputs, coldestDay(model, climate).temperatures);
  const from = LEAD_DAYS * MINUTES_PER_DAY;
  let midnightBtu = 0;
  runTo(world, start, inputs, {
    minute: from + days * MINUTES_PER_DAY,
    see: (state) => {
      if (state.minute % MINUTES_PER_DAY === 0) midnightBtu = state.meters.burnerBtu;
      if (state.minute < from) return;
      const minute = state.minute - from;
      const { directWm2, diffuseWm2 } = light(state.minute);
      for (const [signal, value] of [
        ...sensed(world, state, midnightBtu),
        [WEATHER.sunDirect, directWm2] as const,
        [WEATHER.sunDiffuse, diffuseWm2] as const,
        [WEATHER.outdoor, state.outdoorF] as const,
      ])
        say(signal, minute, value);
    },
  });
  return { startMs: startMs + from * MS_PER_MINUTE, days, samples };
}
