import { HOURS_PER_DAY } from '@niagara/basics';
// What the server and the web app agree on. The server validates with these, the docs are generated from them, and the
// web app takes its types from them.
import { z } from 'zod';
import { Cycle } from './cycles.ts';
import { Reading } from './reading.ts';

const DAYS = 31;
export const MAX_HISTORY_HOURS = DAYS * HOURS_PER_DAY;
const MAX_SIGNALS = 20;
const MAX_EVENTS = 200;
const DEFAULT_EVENTS = 50;

const Hours = z.coerce.number().int().min(1).max(MAX_HISTORY_HOURS).default(HOURS_PER_DAY);

export const SourceHealth = z.object({
  source: z.enum(['viessmann', 'mqtt', 'weather']),
  connected: z.boolean(),
  lastReadingAt: z.iso.datetime().nullable(),
  /** Why it is not connected, in a few words. Never a credential or an address. */
  problem: z.string().nullable(),
});
export const Latest = z.object({ readings: z.array(Reading), sources: z.array(SourceHealth) });

export const HistoryQuery = z.object({
  signals: z
    .string()
    .transform((list) => list.split(',').filter(Boolean))
    .pipe(z.array(z.string()).min(1).max(MAX_SIGNALS)),
  hours: Hours,
});
/** Averages over equal stretches of time, oldest first. */
export const Point = z.object({ at: z.iso.datetime(), value: z.number() });
export const History = z.object({
  bucketSeconds: z.number(),
  series: z.record(z.string(), z.array(Point)),
});

export const EventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_EVENTS).default(DEFAULT_EVENTS),
});
/** An on/off point changing. */
export const Event = z.object({ at: z.iso.datetime(), signal: z.string(), on: z.boolean() });
export const Events = z.object({ events: z.array(Event) });

export const CyclesQuery = z.object({ hours: Hours });
export const Cycles = z.object({ cycles: z.array(Cycle) });

export const Problem = z.object({ message: z.string() });

export type SourceHealth = z.infer<typeof SourceHealth>;
export type Latest = z.infer<typeof Latest>;
export type History = z.infer<typeof History>;
export type HistoryPoint = z.infer<typeof Point>;
export type Event = z.infer<typeof Event>;
