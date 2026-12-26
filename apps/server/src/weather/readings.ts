import { MS_PER_HOUR, MS_PER_SECOND } from '@niagara/basics';
import type { Reading, Signal } from '@niagara/telemetry';
import type { Hourly } from './client.ts';

const HALF_HOUR_MS = MS_PER_HOUR / 2;
/** Open-Meteo gives sunlight as the average of the hour before its time, and everything else as it was at that time. */
const isHourBefore = (variable: string) => /irradiance|radiation/.test(variable);

export const variablesOf = (signals: Signal[]): string[] =>
  signals.flatMap(({ source }) => (source.kind === 'weather' ? [source.variable] : []));

/** The hours that are over. An average is put in the middle of its hour, where it is closest to true. */
export function readingsFrom(signals: Signal[], hourly: Hourly, now: Date): Reading[] {
  return signals.flatMap(({ id, source }): Reading[] => {
    if (source.kind !== 'weather') return [];
    const early = isHourBefore(source.variable) ? HALF_HOUR_MS : 0;
    const values = hourly[source.variable] ?? [];
    return hourly.time.flatMap((seconds, i): Reading[] => {
      const value = values[i];
      const ms = seconds * MS_PER_SECOND;
      if (ms > now.getTime() || value === null || value === undefined) return [];
      const at = new Date(ms - early).toISOString();
      return [{ signal: id, at, value, quality: 'estimated' }];
    });
  });
}
