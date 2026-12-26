import { celsiusToF, parseValue, type Reading, type Signal } from '@niagara/telemetry';
import type { Feature } from './client.ts';

const BROKEN = new Set<unknown>(['error', 'notConnected']);

function readValue(signal: Signal, property: string, feature: Feature | undefined): number | null {
  const found = feature?.properties[property];
  if (!found || BROKEN.has(feature?.properties.status?.value)) return null;
  const value = parseValue(signal.unit, found.value);
  return value !== null && found.unit === 'celsius' ? celsiusToF(value) : value;
}

/** One reading for each boiler signal. A feature that is missing or broken gives an invalid one. */
export function readingsFrom(signals: Signal[], features: Feature[], at: Date): Reading[] {
  const byName = new Map(features.map((f) => [f.feature, f]));
  return signals.flatMap((signal): Reading[] => {
    if (signal.source.kind !== 'viessmann') return [];
    const value = readValue(signal, signal.source.property, byName.get(signal.source.feature));
    const quality = value === null ? 'invalid' : 'good';
    return [{ signal: signal.id, at: at.toISOString(), value, quality }];
  });
}
