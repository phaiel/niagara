import type { House } from '@niagara/house';
import type { Reading } from './reading.ts';
import { circuitSignals } from './signals.ts';

/** Btu/h for each gpm and °F: 8.33 lb per gallon of water, 60 minutes. Glycol would carry less. */
export const WATER_BTU = 500;
/** Readings this old, or this far apart, do not describe the same moment. */
const MAX_AGE_MS = 120_000;
const MAX_SKEW_MS = 90_000;

function together(readings: (Reading | undefined)[], now: Date): number[] | null {
  const values: number[] = [];
  const times: number[] = [];
  for (const reading of readings) {
    if (!reading || reading.value === null || reading.quality === 'invalid') return null;
    values.push(reading.value);
    times.push(Date.parse(reading.at));
  }
  const oldest = Math.min(...times);
  const fresh = now.getTime() - oldest <= MAX_AGE_MS && Math.max(...times) - oldest <= MAX_SKEW_MS;
  return fresh ? values : null;
}

/** Heat each circuit is delivering, from its flow and temperatures. A circuit with an old reading gives nothing. */
export function deriveHeat(
  { plant }: House,
  latest: ReadonlyMap<string, Reading>,
  now: Date,
): Reading[] {
  return plant.circuits.flatMap(({ id }): Reading[] => {
    const ids = circuitSignals(id);
    const values = together(
      [ids.flow, ids.supply, ids.return].map((s) => latest.get(s)),
      now,
    );
    if (!values) return [];
    const [flow = 0, supply = 0, back = 0] = values;
    return [
      {
        signal: ids.heat,
        at: now.toISOString(),
        value: WATER_BTU * flow * (supply - back),
        quality: 'estimated',
      },
    ];
  });
}
