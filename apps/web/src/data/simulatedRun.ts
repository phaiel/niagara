import { type House, houses } from '@niagara/house';
import {
  calibratedModel,
  coldestDay,
  type Inputs,
  type State,
  startOf,
  step,
  type Traits,
  type World,
  worldOf,
} from '@niagara/physics';
import { sensed } from '@niagara/twin';
import { recentAnswers } from './recent.ts';
import { inputsOf, type Scenario } from './scenario.ts';

// One house running through one scenario, up to now. It remembers what its sensors would have said every minute.

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;
/** Days run before the first one shown, for the walls to take up the weather. */
const LEAD_DAYS = 2;
/** Minutes worked out before the page gets a turn: a few milliseconds of work. */
const BREATH = 120;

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

/** Which house is living through what, corrected by what its readings have taught. */
export type Simulated = { houseId: string; scenario: Scenario; traits: Traits };

function record(run: Run): void {
  const { world, state, series } = run;
  for (const [signal, value] of sensed(world, state, run.midnightBtu)) {
    const known = series.get(signal);
    if (known) known.push(value);
    else series.set(signal, [value]);
  }
}

function begin({ houseId, scenario, traits }: Simulated, days: number, now: Date): Run {
  const house = houses(scenario.answers).find((h: House) => h.id === houseId);
  if (!house) throw new Error(`No house called ${houseId}`);
  const model = calibratedModel(house, traits);
  const world = worldOf(model);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days - LEAD_DAYS);
  const inputs = inputsOf(house, scenario, start.getTime());
  const climate = { outdoorF: inputs.outdoorF(0), groundF: house.site.groundF };
  const settled = coldestDay(model, climate, inputs.shut).temperatures;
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

/** Runs kept. Older ones are worked out again if they are asked for. */
const KEPT = 4;
const recentRun = recentAnswers<Run>(KEPT);

/** The run for a scenario, brought up to now. A longer window is a run of its own, so the short one stays quick. */
export const runFor = (simulated: Simulated, days: number, now: Date) =>
  recentRun(JSON.stringify([simulated, days]), async (before) =>
    catchUp((await before) ?? begin(simulated, days, now), now),
  );
