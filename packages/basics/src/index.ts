// What every package needs and none owns: units of time and angle, and sums. Nothing here knows about a house.

export const MS_PER_SECOND = 1000;
export const SECONDS_PER_MINUTE = 60;
export const MINUTES_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * MINUTES_PER_HOUR;
export const SECONDS_PER_DAY = SECONDS_PER_HOUR * HOURS_PER_DAY;
export const MINUTES_PER_DAY = MINUTES_PER_HOUR * HOURS_PER_DAY;
export const MS_PER_MINUTE = MS_PER_SECOND * SECONDS_PER_MINUTE;
export const MS_PER_HOUR = MS_PER_SECOND * SECONDS_PER_HOUR;
export const MS_PER_DAY = MS_PER_SECOND * SECONDS_PER_DAY;

/** Degrees. */
export const FULL_TURN = 360;
export const HALF_TURN = FULL_TURN / 2;
export const RIGHT_ANGLE = HALF_TURN / 2;
export const RADIANS_PER_DEGREE = Math.PI / HALF_TURN;

export const PERCENT = 100;

const CLOCK = ['year', 'month', 'day', 'hour', 'minute', 'second'] as const;

function clockIn(zone: string, ms: number): Record<(typeof CLOCK)[number], number> {
  const values = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms))) {
    if (part.type !== 'literal' && part.type in values)
      values[part.type as (typeof CLOCK)[number]] = Number(part.value);
  }
  return values;
}

function shownAsUtc(clock: Record<(typeof CLOCK)[number], number>): number {
  return Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second);
}

/** The instant a calendar day begins in `zone`, `daysBack` days before the day `at` falls on there. */
export function midnightIn(zone: string, at: Date, daysBack = 0): number {
  const today = clockIn(zone, at.getTime());
  const civil = new Date(Date.UTC(today.year, today.month - 1, today.day - daysBack));
  const wanted = Date.UTC(civil.getUTCFullYear(), civil.getUTCMonth(), civil.getUTCDate());
  let ms = wanted;
  for (let i = 0; i < 2; i++) ms += wanted - shownAsUtc(clockIn(zone, ms));
  return ms;
}

export function sum(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}
/** Of at least one value: the average of none is not a number. */
export const mean = (values: readonly number[]) => sum(values) / values.length;
