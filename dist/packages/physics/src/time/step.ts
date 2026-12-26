import { burner, type System, sensors, thermostats, valves, weather } from './controls.ts';
import { heat } from './heat.ts';
import type { Inputs, State } from './state.ts';
import { sunshine } from './sunshine.ts';
import type { World } from './world.ts';

/** The whole house, in the order cause runs through it. This list is the only place the order is written. */
export const SYSTEMS: readonly System[] = [
  weather,
  sunshine,
  valves,
  thermostats,
  burner,
  heat,
  sensors,
];

/** One step: a minute, unless the world was made for another. */
export function step(world: World, state: State, inputs: Inputs): State {
  const now = { ...state };
  for (const system of SYSTEMS) Object.assign(now, system(world, now, inputs));
  now.minute = state.minute + world.stepMin;
  return now;
}

/** Runs until `minute`, showing each new state to `see`. */
export function runTo(
  world: World,
  state: State,
  inputs: Inputs,
  { minute, see }: { minute: number; see?: (state: State) => void },
): State {
  let now = state;
  while (now.minute < minute) {
    now = step(world, now, inputs);
    see?.(now);
  }
  return now;
}
