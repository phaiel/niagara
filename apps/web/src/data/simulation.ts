// A made-up day for trying the app without equipment. It is shown only when Simulation is picked, and never stored.
import type { House } from '@niagara/house';
import {
  areaSignals,
  BOILER,
  type Cycle,
  circuitSignals,
  deriveHeat,
  type Event,
  type HistoryPoint,
  type Latest,
  type Reading,
  signalsOf,
  valveSignal,
} from '@niagara/telemetry';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const HOURS_PER_DAY = 24;

const BOILER_VALUES: Record<string, number> = {
  [BOILER.burning]: 1,
  [BOILER.modulation]: 12.6,
  [BOILER.hours]: 471,
  [BOILER.starts]: 778,
  [BOILER.supply]: 109.7,
  [BOILER.return]: 98.8,
  [BOILER.gasToday]: 5,
  [BOILER.outdoor]: 38,
};
const CIRCUIT_VALUES = [
  { supply: 108.8, return: 95.8, flow: 1.65 },
  { supply: 92.3, return: 84.3, flow: 1.1 },
];
/** Setpoint, how far the room sits from it, and whether its thermostat is calling; repeated down the list of areas. */
const ROOM_VALUES = [
  { setpoint: 70, off: 0.1, calling: 0 },
  { setpoint: 71, off: 0.2, calling: 1 },
  { setpoint: 71, off: -0.2, calling: 1 },
  { setpoint: 69, off: -0.5, calling: 0 },
  { setpoint: 69, off: -0.8, calling: 1 },
  { setpoint: 68, off: -0.2, calling: 0 },
  { setpoint: 69, off: 0.4, calling: 0 },
];

function roomValues({ areas }: House): [string, number][] {
  const heated = areas.flatMap(({ id, thermostat }) => (thermostat ? [{ id, thermostat }] : []));
  return heated.flatMap(({ id, thermostat }, i): [string, number][] => {
    const room = ROOM_VALUES[i % ROOM_VALUES.length];
    if (!room) return [];
    const ids = areaSignals(id);
    return [
      [ids.temperature, room.setpoint + room.off],
      [ids.setpoint, room.setpoint],
      [ids.call, room.calling],
      ...thermostat.valves.map((v): [string, number] => [valveSignal(v.id), room.calling]),
    ];
  });
}

const circuitValues = ({ plant }: House): [string, number][] =>
  plant.circuits.flatMap(({ id }, i): [string, number][] => {
    const water = CIRCUIT_VALUES[i % CIRCUIT_VALUES.length];
    const ids = circuitSignals(id);
    return water
      ? [
          [ids.supply, water.supply],
          [ids.return, water.return],
          [ids.flow, water.flow],
        ]
      : [];
  });

export function simulateLatest(house: House, now: Date): Latest {
  const values = [...Object.entries(BOILER_VALUES), ...roomValues(house), ...circuitValues(house)];
  const at = now.toISOString();
  const readings = values.map(
    ([signal, value]): Reading => ({ signal, at, value, quality: 'good' }),
  );
  const heat = deriveHeat(house, new Map(readings.map((r) => [r.signal, r])), now);
  return { readings: [...readings, ...heat], sources: [] };
}

/** A gentle day around each signal's present value. */
export function simulateHistory(house: House, signals: string[], hours: number, now: Date) {
  const POINTS = 96;
  const SWING = 0.9;
  const latest = new Map(simulateLatest(house, now).readings.map((r) => [r.signal, r.value ?? 0]));
  const step = (hours * MS_PER_HOUR) / POINTS;
  const points = (signal: string): HistoryPoint[] =>
    Array.from({ length: POINTS + 1 }, (_, i) => {
      const at = now.getTime() - (POINTS - i) * step;
      const turn = ((at / MS_PER_HOUR) % HOURS_PER_DAY) / HOURS_PER_DAY;
      const swing = signal.endsWith('.setpoint')
        ? 0
        : SWING * Math.sin(2 * Math.PI * (turn + signal.length / HOURS_PER_DAY));
      return { at: new Date(at).toISOString(), value: (latest.get(signal) ?? 0) + swing };
    });
  return Object.fromEntries(signals.map((s) => [s, points(s)]));
}

export function simulateEvents(house: House, now: Date): Event[] {
  const MINUTES_APART = 15;
  const points = signalsOf(house).filter((s) => s.unit === null && s.id !== BOILER.burning);
  return points.slice(0, points.length).map((signal, i) => ({
    at: new Date(now.getTime() - (i + 1) * MINUTES_APART * MS_PER_MINUTE).toISOString(),
    signal: signal.id,
    on: i % 3 !== 0,
  }));
}

export function simulateCycles(hours: number, now: Date): Cycle[] {
  const MINUTES_APART = 95;
  const LENGTHS = [36, 22, 8, 41, 30, 17];
  const count = Math.floor((hours * 60) / MINUTES_APART);
  return Array.from({ length: count }, (_, i) => {
    const start = now.getTime() - (count - i) * MINUTES_APART * MS_PER_MINUTE;
    const minutes = LENGTHS[i % LENGTHS.length] ?? 0;
    return {
      startedAt: new Date(start).toISOString(),
      stoppedAt: new Date(start + minutes * MS_PER_MINUTE).toISOString(),
      complete: true,
    };
  });
}
