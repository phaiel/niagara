import { houses } from '@niagara/house';
import { type Reading, signalsOf, WEATHER } from '@niagara/telemetry';
import { expect, test } from 'vitest';
import type { Store } from '../database/store.ts';
import { createHealth } from '../health.ts';
import { createLog } from '../log.ts';
import { Hourly, MAX_PAST_DAYS } from './client.ts';
import { pollWeather } from './collect.ts';
import { readingsFrom } from './readings.ts';

const house = houses()[0];
if (!house) throw new Error('No house');
const signals = signalsOf(house);
const NOON = Date.parse('2026-12-26T12:00Z') / 1000;
/** Laid out as Open-Meteo answers with timeformat=unixtime. */
const { hourly } = Hourly.parse({
  latitude: 41.48,
  longitude: -81.82,
  utc_offset_seconds: 0,
  hourly_units: { time: 'unixtime' },
  hourly: {
    time: [NOON - 3600, NOON, NOON + 3600],
    temperature_2m: [28.1, null, 31],
    direct_normal_irradiance: [310, 420, 500],
    diffuse_radiation: [60, 70, 80],
  },
});
const now = new Date((NOON + 600) * 1000);
const said = (id: string) =>
  readingsFrom(signals, hourly, now)
    .filter((r) => r.signal === id)
    .map((r) => [r.at, r.value]);

test('sunlight is an average, so it belongs to the middle of the hour before', () => {
  expect(said(WEATHER.sunDirect)).toEqual([
    ['2026-12-26T10:30:00.000Z', 310],
    ['2026-12-26T11:30:00.000Z', 420],
  ]);
});

test('a forecast of hours to come is not a reading, and neither is a hole', () => {
  expect(said(WEATHER.outdoor)).toEqual([['2026-12-26T11:00:00.000Z', 28.1]]);
});

test.each([
  ['asks for all it can the first time', null, MAX_PAST_DAYS],
  ['asks for the days it was off', 6.5, 7],
])('%s', async (_, daysAgo, asked) => {
  const at = new Date(Date.now() - (daysAgo ?? 0) * 86_400_000).toISOString();
  const latest = async (ids: string[]): Promise<Reading[]> =>
    daysAgo === null ? [] : ids.map((signal) => ({ signal, at, value: 1, quality: 'estimated' }));
  const saved: Reading[] = [];
  const store = { latest, save: async (r: Reading[]) => void saved.push(...r) } as unknown as Store;
  const asks: number[] = [];
  const client = async (_variables: string[], days: number) => {
    asks.push(days);
    return hourly;
  };
  const health = createHealth();
  await pollWeather({ client, signals, store, health, log: createLog('error') })();
  expect(asks).toEqual([asked]);
  expect(health.all().find((s) => s.source === 'weather')?.connected).toBe(true);
});
