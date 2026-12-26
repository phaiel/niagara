import type { House } from '@niagara/house';
import { z } from 'zod';

// Open-Meteo: free for a home, no key. It is told where the house is to two decimals, about a kilometre.

const BASE = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 25_000;
/** The furthest back it goes in one request. */
export const MAX_PAST_DAYS = 92;

/** `time` is in seconds since 1970, and every variable has a value for each. */
export const Hourly = z.object({
  hourly: z.object({ time: z.array(z.number()) }).catchall(z.array(z.number().nullable())),
});
export type Hourly = z.infer<typeof Hourly>['hourly'];

export type WeatherClient = (variables: string[], pastDays: number) => Promise<Hourly>;

export const weatherClient =
  ({ latitude, longitude }: House['site']): WeatherClient =>
  async (variables, pastDays) => {
    const query = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      hourly: variables.join(','),
      past_days: String(pastDays),
      forecast_days: '1',
      timeformat: 'unixtime',
      temperature_unit: 'fahrenheit',
    });
    const response = await fetch(`${BASE}?${query}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
    return Hourly.parse(await response.json()).hourly;
  };
