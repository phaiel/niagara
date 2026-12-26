import { MS_PER_SECOND } from '@niagara/basics';
import { z } from 'zod';

/** How far a stored value can be trusted. `estimated` is calculated from other readings. */
export const Quality = z.enum(['good', 'estimated', 'invalid']);

export const Reading = z.object({
  signal: z.string(),
  /** When it was true, ISO 8601. */
  at: z.iso.datetime(),
  /** On/off points are 1 and 0. Null when the source sent something unusable. */
  value: z.number().nullable(),
  quality: Quality,
});

export type Quality = z.infer<typeof Quality>;
export type Reading = z.infer<typeof Reading>;

/** What the app says about a reading: Project Haystack's words. */
export type Status = 'ok' | 'stale' | 'fault' | 'unknown';

/** A source may miss this many reports before its last one counts as old. */
const MISSED_REPORTS = 3;

export const ageSeconds = (at: string, now: Date) =>
  (now.getTime() - Date.parse(at)) / MS_PER_SECOND;

export function statusOf(reading: Reading | undefined, everySeconds: number, now: Date): Status {
  if (!reading) return 'unknown';
  if (reading.quality === 'invalid' || reading.value === null) return 'fault';
  return ageSeconds(reading.at, now) > everySeconds * MISSED_REPORTS ? 'stale' : 'ok';
}
