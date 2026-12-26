import { MINUTES_PER_DAY } from '@niagara/basics';
import { builtHouse } from '@niagara/house';
import { calibratedModel, runTo, startOf, tuned, worldOf } from '@niagara/physics';
import {
  areaSignals,
  BOILER,
  circuitSignals,
  signalsOf,
  type Trial,
  WEATHER,
} from '@niagara/telemetry';
import { beforeAll, describe, expect, test } from 'vitest';
import { accuracyOf, clearlyBetter } from './accuracy.ts';
import { pretendInputs, pretendRecording } from './pretend.ts';
import type { Recording } from './recording.ts';
import { comparableDays, rehearse } from './rehearse.ts';
import { replayOf } from './replay.ts';
import { sensed } from './sensed.ts';
import { tune } from './tune.ts';

const house = builtHouse();
const model = calibratedModel(house);
const START = Date.parse('2027-01-05T05:00Z');
/** Tuning takes a minute or two. */
const TUNING_MS = 600_000;

const without = (recording: Recording, dropped: (signal: string) => boolean): Recording => ({
  ...recording,
  samples: new Map([...recording.samples].filter(([signal]) => !dropped(signal))),
});
/** Nothing from these signals between two minutes. */
const silenced = (recording: Recording, signal: string, from: number, to: number): Recording => {
  const samples = recording.samples.get(signal) ?? { at: [], values: [] };
  const kept = samples.at.map((at) => at < from || at > to);
  const cut = {
    at: samples.at.filter((_, i) => kept[i]),
    values: samples.values.filter((_, i) => kept[i]),
  };
  return { ...recording, samples: new Map([...recording.samples, [signal, cut]]) };
};

test('every signal of the house but the weather comes out of the state, so both ends use the same names', () => {
  const world = worldOf(model);
  const { inputs } = pretendInputs(model, START, 1);
  const state = runTo(world, startOf(world, inputs, new Map()), inputs, { minute: 5 });
  const weather = Object.values(WEATHER) as string[];
  const reported = signalsOf(house).map((s) => s.id);
  expect(
    sensed(world, state, 0)
      .map(([signal]) => signal)
      .sort(),
  ).toEqual(reported.filter((id) => !weather.includes(id)).sort());
});

describe('a recorded week', () => {
  const recording = pretendRecording({ model, startMs: START, days: 5 });
  const replay = replayOf(house, recording);

  test('put through the house it came from, gives the same rooms and the same heat', () => {
    const accuracy = accuracyOf(rehearse(model, replay, comparableDays(replay)));
    expect(accuracy?.roomsF).toBeLessThan(0.4);
    expect(accuracy?.heat).toBeLessThan(0.05);
  });

  test('put through another house, does not', () => {
    const other = tuned(model, { heat_loss: 0.8 });
    const accuracy = accuracyOf(rehearse(other, replay, comparableDays(replay)));
    expect(accuracy?.roomsF).toBeGreaterThan(1.5);
  });

  test('is compared from the third day, once the walls have caught up', () => {
    expect(comparableDays(replay)).toEqual([2, 3, 4]);
  });

  test('loses the days a sensor was down, and those the walls need after it', () => {
    const cut = silenced(
      recording,
      areaSignals('living').setpoint,
      MINUTES_PER_DAY,
      MINUTES_PER_DAY + 300,
    );
    const down = without(cut, (s) => s === areaSignals('living').call || s === 'living_valve.open');
    expect(replayOf(house, down).usable).toEqual([true, false, true, true, true]);
    expect(comparableDays(replayOf(house, down))).toEqual([4]);
  });

  test('a valve that says nothing leaves it to the thermostat’s call', () => {
    const silent = replayOf(
      house,
      without(recording, (s) => s === 'laundry_valve.open'),
    );
    expect(silent.usable.every(Boolean)).toBe(true);
    let agree = 0;
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++)
      if (silent.inputs.valveOpen('laundry', minute) === replay.inputs.valveOpen('laundry', minute))
        agree++;
    expect(agree / MINUTES_PER_DAY).toBeGreaterThan(0.98);
  });

  test('without its own outdoor sensor it uses the weather service', () => {
    const { inputs, usable } = replayOf(
      house,
      without(recording, (s) => s === BOILER.outdoor),
    );
    expect(usable.every(Boolean)).toBe(true);
    expect(Math.abs(inputs.outdoorF(900) - replay.inputs.outdoorF(900))).toBeLessThan(1);
  });

  test('without sunlight no day counts: the sun would be learned as something else', () => {
    const dark = replayOf(
      house,
      without(recording, (s) => s === WEATHER.sunDirect),
    );
    expect(dark.usable.some(Boolean)).toBe(false);
  });

  test('the pipe of a pump that is off says nothing about the water', () => {
    const [direct] = house.plant.circuits.filter((c) => !c.mixing);
    const ids = circuitSignals(direct?.id ?? '');
    const flat = (value: number) => ({
      at: Array.from({ length: 5 * MINUTES_PER_DAY }, (_, i) => i),
      values: Array.from({ length: 5 * MINUTES_PER_DAY }, () => value),
    });
    const off = new Map([...recording.samples, [ids.flow, flat(0)], [ids.supply, flat(70)]]);
    const { inputs } = replayOf(house, { ...recording, samples: off });
    expect(inputs.supplyF(direct?.id ?? '', 700)).toBeGreaterThan(80);
  });

  test('gas stands in for the heat meters, midnight and all', () => {
    const metered = (id: string) => house.plant.circuits.some((c) => id.startsWith(`${c.id}.`));
    const gasOnly = replayOf(house, without(recording, metered));
    expect(gasOnly.heat.map((h) => h.circuit)).toEqual([null, null, null, null, null]);
    const all = (r: typeof replay) => r.heat.reduce((sum, h) => sum + h.btu, 0);
    expect(Math.abs(all(gasOnly) / all(replay) - 1)).toBeLessThan(0.05);
  });
});

test('the first day compared starts as warm as the real one did, however the days before it went', () => {
  const heavy = tuned(model, { heat_loss: 0.8, heat_held: 1.4 });
  const replay = replayOf(house, pretendRecording({ model: heavy, startMs: START, days: 3 }));
  const accuracy = accuracyOf(rehearse(heavy, replay, [2]));
  expect(accuracy?.roomsF).toBeLessThan(0.35);
});

describe('a new tuning', () => {
  test('takes over only when it is clearly better', () => {
    const current = { roomsF: 1, heat: 0.1 };
    expect(clearlyBetter({ roomsF: 0.5, heat: 0.1 }, current)).toBe(true);
    expect(clearlyBetter({ roomsF: 0.99, heat: 0.1 }, current)).toBe(false);
    expect(clearlyBetter({ roomsF: 0.8, heat: 0.3 }, current)).toBe(false);
  });

  test('waits for enough days', () => {
    const recording = pretendRecording({ model, startMs: START, days: 4 });
    expect(tune(house, recording, {})).toEqual({ days: 2, trial: null });
  });
});

describe('a house that is not as described', () => {
  const TRUTH: Record<string, number> = {
    heat_loss: 0.85,
    heat_held: 1.25,
    sun: 0.75,
    'rear_room_radiator.output': 0.75,
    'front_bedroom_radiator.output': 1.3,
  };
  let trial: Trial | null = null;
  beforeAll(() => {
    const real = tuned(model, TRUTH);
    const recording = pretendRecording({ model: real, startMs: START, days: 12, seed: 4 });
    trial = tune(house, recording, {}).trial;
  }, TUNING_MS);

  test('is predicted on days the tuner never saw', () => {
    expect(trial?.before.roomsF).toBeGreaterThan(1.5);
    expect(trial?.after.roomsF).toBeLessThan(0.4);
    expect(trial?.after.heat).toBeLessThan(0.08);
    expect(trial?.adopted).toBe(true);
    expect(Date.parse(trial?.testedTo ?? '') - Date.parse(trial?.testedFrom ?? '')).toBe(
      3 * 86_400_000,
    );
  });

  test('is found out, trait by trait', () => {
    for (const { id, value } of trial?.traits ?? [])
      expect(Math.abs(Math.log(value / (TRUTH[id] ?? 1))), id).toBeLessThan(0.12);
  });

  test('is mostly within the ranges it gives', () => {
    const traits = trial?.traits ?? [];
    const within = traits.filter(({ id, low, high }) => {
      const real = TRUTH[id] ?? 1;
      return low <= real && real <= high;
    });
    expect(within.length).toBeGreaterThanOrEqual(traits.length - 2);
  });
});
