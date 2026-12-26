import { MINUTES_PER_DAY, MINUTES_PER_HOUR, sum } from '@niagara/basics';
import type { House } from '@niagara/house';
import { BOILER, circuitSignals } from '@niagara/telemetry';
import { knownShare, type Recording, type Samples, type Track } from './recording.ts';
import { HEAT_STRETCH_MIN, KNOWN_SHARE } from './settings.ts';

/** Heat somebody metered: from one circuit, or null for all the boiler made. */
export type HeatSeen = { circuit: number | null; from: number; to: number; btu: number };

const stretches = (minutes: number, length: number) =>
  Array.from({ length: minutes / length }, (_, i) => ({ from: i * length, to: (i + 1) * length }));

function byCircuit(circuit: number, track: Track): HeatSeen[] {
  return stretches(track.values.length, HEAT_STRETCH_MIN)
    .filter(({ from, to }) => knownShare(track, from, to) >= KNOWN_SHARE)
    .map(({ from, to }) => ({
      circuit,
      from,
      to,
      btu: sum(track.values.subarray(from, to)) / MINUTES_PER_HOUR,
    }));
}

/** What a meter that goes back to zero every midnight added over some minutes. */
function added({ at, values }: Samples, from: number, to: number): number {
  let sum = 0;
  for (let i = 1; i < at.length; i++) {
    const [minute, value, before] = [at[i] ?? 0, values[i] ?? 0, values[i - 1] ?? 0];
    if (minute > from && minute <= to) sum += value >= before ? value - before : value;
  }
  return sum;
}

function byGas(house: House, recording: Recording, gas: Track): HeatSeen[] {
  const samples = recording.samples.get(BOILER.gasToday);
  const { reading } = house;
  if (!(reading && samples)) return [];
  const btuPerM3 = reading.btuPerM3 * reading.efficiency;
  return stretches(gas.values.length, MINUTES_PER_DAY)
    .filter(({ from, to }) => knownShare(gas, from, to) >= KNOWN_SHARE)
    .map(({ from, to }) => ({
      circuit: null,
      from,
      to,
      btu: added(samples, from, to) * btuPerM3,
    }));
}

/** The metered heat to hold a model to: the circuits' own meters, or the boiler's gas while there are none. */
export function heatSeen(
  house: House,
  recording: Recording,
  read: (signal: string) => Track | null,
): HeatSeen[] {
  const metered = house.plant.circuits.flatMap(({ id }, i) => {
    const track = read(circuitSignals(id).heat);
    return track ? byCircuit(i, track) : [];
  });
  const gas = read(BOILER.gasToday);
  return metered.length || !gas ? metered : byGas(house, recording, gas);
}
