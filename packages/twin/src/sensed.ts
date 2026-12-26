import { PERCENT } from '@niagara/basics';
import type { State, World } from '@niagara/physics';
import { areaSignals, BOILER, circuitSignals, valveSignal, WATER_BTU } from '@niagara/telemetry';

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

/** What the house's sensors would say of a state, by signal. `midnightBtu` is the burner's total when the day began. */
export const sensed = (world: World, state: State, midnightBtu: number): [string, number][] => [
  ...plantValues(world, state, midnightBtu),
  ...thermostatValues(world, state),
];
