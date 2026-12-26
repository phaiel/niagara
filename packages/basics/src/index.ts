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

export function sum(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}
/** Of at least one value: the average of none is not a number. */
export const mean = (values: readonly number[]) => sum(values) / values.length;
