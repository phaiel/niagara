import { type House, houses } from '@niagara/house';
import {
  calibratedModel,
  coldestDay,
  type Inputs,
  type State,
  startOf,
  step,
  type World,
  worldOf,
} from '@niagara/physics';
import { areaSignals, BOILER, circuitSignals, valveSignal, WATER_BTU } from '@niagara/telemetry';
import { inputsOf, type Scenario } from './scenario.ts';

// One house running through one scenario, up to now. It remembers what its sensors would have said every minute.

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;
/** Days run before the first one shown, for the walls to take up the weather. */
const LEAD_DAYS = 2;
/** Minutes worked out before the page gets a turn: a few milliseconds of work. */
const BREATH = 120;
const PERCENT = 100;

export type Run = {
  /** The midnight that minute 0 is. */
  startMs: number;
  world: World;
  inputs: Inputs;
  state: State;
  /** Burner total at the last midnight. */
  midnightBtu: number;
  /** One value a minute for each signal. */
  series: Map<string, number[]>;
};

const bit = (on: boolean) => (on ? 1 : 0);

function plantValues({ house }: World, state: State, midnightBtu: number): [string, number][] {
  const { burner, circuits, meters, waterF } = state;
  const drawn = circuits.reduce((sum, c) => sum + c.btuh, 0);
  const gpm = circuits.reduce((sum, c) => sum + c.gpm, 0);
  const cooled = (btuh: number, flow: number) => (flow > 0 ? btuh / (WATER_BTU * flow) : 0);
  const { reading, plant } = house;
  const gas = reading
    ? (meters.burnerBtu - midnightBtu) / (reading.efficiency * reading.btuPerM3)
    : 0;
  return [
    [BOILER.burning, bit(burner.on)],
    [BOILER.modulation, (burner.btuh / plant.boiler.maxBtuh) * PERCENT],
    [BOILER.hours, meters.burnerHours],
    [BOILER.starts, meters.starts],
    [BOILER.supply, waterF],
    [BOILER.return, waterF - cooled(drawn, gpm)],
    [BOILER.gasToday, gas],
    [BOILER.outdoor, state.outdoorF],
    ...plant.circuits.flatMap(({ id }, i): [string, number][] => {
      const { supplyF, btuh, gpm: flow } = circuits[i] ?? { supplyF: 0, btuh: 0, gpm: 0 };
      const ids = circuitSignals(id);
      return [
        [ids.supply, supplyF],
        [ids.return, supplyF - cooled(btuh, flow)],
        [ids.flow, flow],
        [ids.heat, btuh],
      ];
    }),
  ];
}

function thermostatValues({ house, controls }: World, state: State): [string, number][] {
  return controls.flatMap(({ area }, i): [string, number][] => {
    const thermostat = house.areas.find((a) => a.id === area)?.thermostat;
    const control = state.controls[i];
    if (!(thermostat && control)) return [];
    const ids = areaSignals(area);
    return [
      [ids.temperature, control.sensedF],
      [ids.setpoint, control.setpointF],
      [ids.call, bit(control.calling)],
      ...thermostat.valves.map((v): [string, number] => [valveSignal(v.id), bit(control.open)]),
    ];
  });
}

function record(run: Run): void {
  const { world, state, series } = run;
  const values = [...plantValues(world, state, run.midnightBtu), ...thermostatValues(world, state)];
  for (const [signal, value] of values) {
    const known = series.get(signal);
    if (known) known.push(value);
    else series.set(signal, [value]);
  }
}

function begin(houseId: string, scenario: Scenario, days: number, now: Date): Run {
  const house = houses(scenario.answers).find((h: House) => h.id === houseId);
  if (!house) throw new Error(`No house called ${houseId}`);
  const model = calibratedModel(house);
  const world = worldOf(model);
  const inputs = inputsOf(house, scenario);
  const climate = { outdoorF: inputs.outdoorF(0), groundF: house.site.groundF };
  const settled = coldestDay(model, climate, inputs.shut).temperatures;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days - LEAD_DAYS);
  const state = startOf(world, inputs, settled);
  const run = {
    startMs: start.getTime(),
    world,
    inputs,
    state,
    midnightBtu: 0,
    series: new Map(),
  };
  record(run);
  return run;
}

/** Steps a run up to now, a little at a time so the page stays quick. */
async function catchUp(run: Run, now: Date): Promise<Run> {
  const minute = Math.floor((now.getTime() - run.startMs) / MS_PER_MINUTE);
  while (run.state.minute < minute) {
    run.state = step(run.world, run.state, run.inputs);
    if (run.state.minute % MINUTES_PER_DAY === 0) run.midnightBtu = run.state.meters.burnerBtu;
    record(run);
    if (run.state.minute % BREATH === 0) await new Promise((resume) => setTimeout(resume));
  }
  return run;
}

const runs = new Map<string, Promise<Run>>();
/** Runs kept. Older ones are worked out again if they are asked for. */
const KEPT = 4;

/** The run for a scenario, brought up to now. A longer window is a run of its own, so the short one stays quick. */
export function runFor(houseId: string, scenario: Scenario, days: number, now: Date): Promise<Run> {
  const key = JSON.stringify([houseId, scenario, days]);
  const before = runs.get(key) ?? Promise.resolve().then(() => begin(houseId, scenario, days, now));
  const after = before.then((run) => catchUp(run, now));
  runs.delete(key);
  runs.set(key, after);
  const oldest = runs.keys().next().value;
  if (runs.size > KEPT && oldest) runs.delete(oldest);
  return after;
}
