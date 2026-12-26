import { FULL_TURN, MS_PER_DAY, RADIANS_PER_DEGREE } from '@niagara/basics';
import type { House } from '@niagara/house';

/** Degrees above the horizon, and compass bearing. */
export type SunPosition = { altitude: number; azimuth: number };

/**
 * The Astronomical Almanac's short formula, good to 0.01° until 2050 (Michalsky, Solar Energy 40, 1988). Degrees, by days
 * since noon on the first day of 2000.
 */
const ALMANAC = {
  epochMs: Date.parse('2000-01-01T12:00Z'),
  longitude: { start: 280.46, perDay: 0.9856474 },
  anomaly: { start: 357.528, perDay: 0.9856003 },
  centre: { once: 1.915, twice: 0.02 },
  tilt: { start: 23.439, perDay: -0.0000004 },
  /** Greenwich sidereal time. */
  turn: { start: 280.46062, perDay: 360.98564737 },
} as const;

const line = ({ start, perDay }: { start: number; perDay: number }, days: number) =>
  start + perDay * days;

export function sunPosition({ latitude, longitude }: House['site'], ms: number): SunPosition {
  const days = (ms - ALMANAC.epochMs) / MS_PER_DAY;
  const g = line(ALMANAC.anomaly, days) * RADIANS_PER_DEGREE;
  const { once, twice } = ALMANAC.centre;
  const ecliptic =
    (line(ALMANAC.longitude, days) + once * Math.sin(g) + twice * Math.sin(2 * g)) *
    RADIANS_PER_DEGREE;
  const tilt = line(ALMANAC.tilt, days) * RADIANS_PER_DEGREE;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const hour = (line(ALMANAC.turn, days) + longitude) * RADIANS_PER_DEGREE - ascension;
  const [sinD, cosD] = [Math.sin(declination), Math.cos(declination)];
  const [sinL, cosL] = [
    Math.sin(latitude * RADIANS_PER_DEGREE),
    Math.cos(latitude * RADIANS_PER_DEGREE),
  ];
  const north = sinD * cosL - cosD * sinL * Math.cos(hour);
  const azimuth = Math.atan2(-cosD * Math.sin(hour), north) / RADIANS_PER_DEGREE;
  return {
    altitude: Math.asin(sinD * sinL + cosD * cosL * Math.cos(hour)) / RADIANS_PER_DEGREE,
    azimuth: (azimuth + FULL_TURN) % FULL_TURN,
  };
}
