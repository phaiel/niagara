import { Cycles, Events, History, Latest, Tuning } from '@niagara/telemetry';
import type { z } from 'zod';

async function get<T extends z.ZodType>(path: string, shape: T): Promise<z.infer<T>> {
  const response = await fetch(`/api/${path}`);
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return shape.parse(await response.json());
}

export const api = {
  latest: () => get('latest', Latest),
  history: async (signals: string[], hours: number) => {
    const query = new URLSearchParams({ signals: signals.join(','), hours: String(hours) });
    return (await get(`history?${query}`, History)).series;
  },
  events: async () => (await get('events', Events)).events,
  tuning: () => get('tuning', Tuning),
  cycles: async (hours: number) => (await get(`cycles?hours=${hours}`, Cycles)).cycles,
};
