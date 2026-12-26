import { MS_PER_DAY, MS_PER_HOUR } from '@niagara/basics';
import type { Signal } from '@niagara/telemetry';
import type { Store } from '../database/store.ts';
import type { Health } from '../health.ts';
import type { Log } from '../log.ts';
import { MAX_PAST_DAYS, type WeatherClient } from './client.ts';
import { readingsFrom, variablesOf } from './readings.ts';

type Parts = { client: WeatherClient; signals: Signal[]; store: Store; health: Health; log: Log };

/** Days to ask for: back to the last reading of the signal that is furthest behind, or as far as it goes. */
async function daysMissing({ signals, store }: Parts, now: Date): Promise<number> {
  const wanted = signals.filter((s) => s.source.kind === 'weather').map((s) => s.id);
  const latest = await store.latest(wanted);
  if (latest.length < wanted.length) return MAX_PAST_DAYS;
  const oldest = Math.min(...latest.map((r) => Date.parse(r.at)));
  return Math.min(MAX_PAST_DAYS, Math.ceil((now.getTime() - oldest) / MS_PER_DAY));
}

/** One poll of the weather. It fills in whatever was missed, so a server that was off for a week loses nothing. */
export const pollWeather = (parts: Parts) => async (): Promise<number> => {
  const { client, signals, store, health, log } = parts;
  try {
    const now = new Date();
    const hourly = await client(variablesOf(signals), await daysMissing(parts, now));
    await store.save(readingsFrom(signals, hourly, now));
    health.ok('weather', now);
  } catch (error) {
    const problem = error instanceof Error ? error.message : 'Unknown problem';
    log.warn({ source: 'weather', problem }, 'poll failed');
    health.down('weather', problem);
  }
  return MS_PER_HOUR;
};
