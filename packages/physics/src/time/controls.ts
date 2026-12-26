import type { Circuit } from '@niagara/house';
import { MINUTES_PER_HOUR } from '../constants.ts';
import {
  BURNER_RESPONSE_MIN,
  CURVE_POWER,
  SENSOR_LAG_MIN,
  THERMOSTAT_SWING_F,
} from './settings.ts';
import type { Inputs, State } from './state.ts';
import type { World } from './world.ts';

/** One part of the house, run once a minute. It takes the state as it finds it and gives back what it changes. */
export type System = (world: World, state: State, inputs: Inputs) => Partial<State>;

export const weather: System = (_, { minute }, { outdoorF }) => ({ outdoorF: outdoorF(minute) });

/** A thermostat calls below its setpoint and stops above it. In between it goes on with what it was doing. */
export const thermostats: System = ({ controls }, state, { setpointF }) => ({
  controls: state.controls.map((control, i) => {
    const setpoint = setpointF(controls[i]?.area ?? '', state.minute);
    const swing = control.calling ? THERMOSTAT_SWING_F : -THERMOSTAT_SWING_F;
    return { ...control, setpointF: setpoint, calling: control.sensedF < setpoint + swing };
  }),
});

/** A zone valve takes about a minute to open, so it follows the call of the minute before. */
export const valves: System = ({ controls }, state, { valveOpen }) => ({
  controls: state.controls.map((control, i) => {
    const recorded = valveOpen(controls[i]?.area ?? '', state.minute);
    return { ...control, open: recorded ?? control.calling };
  }),
});

/** Supply water by the weather: a circuit's design temperature on the design day, less in milder weather. */
export function supplyTargetF({ house }: World, circuit: Circuit, outdoorF: number): number {
  const { indoorF, designOutdoorF } = house.site;
  const share = Math.max(0, (indoorF - outdoorF) / (indoorF - designOutdoorF));
  return indoorF + (circuit.supplyF - indoorF) * share ** CURVE_POWER;
}

/**
 * The boiler's water where a record gives it: what a circuit without a mixing valve was sent. The boiler then has nothing
 * to decide, and `heat` works out what it must have burned.
 */
export function recordedWaterF({ circuits }: World, minute: number, { supplyF }: Inputs) {
  const direct = circuits.find((c) => !c.mixing);
  return direct ? supplyF(direct.id, minute) : null;
}

/**
 * The boiler heats its water to what its hottest circuit is meant to get. When the house takes less than its lowest
 * fire the water runs over, and it stops once it has been over by enough for long enough; it lights again when it has
 * been under for as much.
 */
export const burner: System = (world, state, inputs) => {
  if (recordedWaterF(world, state.minute, inputs) !== null) return {};
  const { minBtuh, maxBtuh, cutoffFMin } = world.house.plant.boiler;
  const off = { burner: { on: false, btuh: 0, overFMin: 0 } };
  if (!state.controls.some((control) => control.open)) return off;

  const targetF = Math.max(...world.circuits.map((c) => supplyTargetF(world, c, state.outdoorF)));
  const underF = targetF - state.waterF;
  const { overFMin, on } = state.burner;
  // A long climb to the target earns nothing, and once the burner has stopped only being under counts.
  const total = Math.max(0, overFMin - (on ? underF : Math.max(0, underF)) * world.stepMin);
  const lit = on ? total < cutoffFMin : total === 0;
  const drawn = state.circuits.reduce((sum, c) => sum + c.btuh, 0);
  const wanted = drawn + (underF * world.waterCapacity) / (BURNER_RESPONSE_MIN / MINUTES_PER_HOUR);
  const btuh = lit ? Math.min(maxBtuh, Math.max(minBtuh, wanted)) : 0;
  return {
    burner: { on: lit, btuh, overFMin: total },
    meters: {
      ...state.meters,
      burnerBtu: state.meters.burnerBtu + btuh * world.stepH,
      burnerHours: state.meters.burnerHours + (lit ? world.stepH : 0),
      starts: state.meters.starts + (lit && !on ? 1 : 0),
    },
  };
};

/** What each thermostat reads: its room, a little behind. */
export const sensors: System = ({ controls, stepMin }, state) => {
  const caughtUp = 1 - Math.exp(-stepMin / SENSOR_LAG_MIN);
  return {
    controls: state.controls.map((control, i) => {
      const roomF = state.rooms[controls[i]?.room ?? 0] ?? control.sensedF;
      return { ...control, sensedF: control.sensedF + (roomF - control.sensedF) * caughtUp };
    }),
  };
};
