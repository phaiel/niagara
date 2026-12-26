import { RADIANS_PER_DEGREE, RIGHT_ANGLE } from '@niagara/basics';
import type { House, Side } from '@niagara/house';
import { type SunPosition, sunPosition } from './position.ts';
import { BTUH_FT2_PER_WM2, DIFFUSE_ADMITTED, SLANT } from './settings.ts';
import { type Shade, sunlitShare } from './shade.ts';

/** The light at one moment, Btu/h·ft²: straight from the sun on a surface that faces it, and from the sky on flat ground. */
export type Sunlight = SunPosition & { beam: number; sky: number };

export const DARK: Sunlight = { altitude: -1, azimuth: 0, beam: 0, sky: 0 };

/** Sunlight from what a weather service gives, W/m²: direct normal and diffuse horizontal. */
export function sunlightAt(
  site: House['site'],
  ms: number,
  { directWm2, diffuseWm2 }: { directWm2: number; diffuseWm2: number },
): Sunlight {
  const position = sunPosition(site, ms);
  if (position.altitude <= 0) return DARK;
  return {
    ...position,
    beam: directWm2 * BTUH_FT2_PER_WM2,
    sky: diffuseWm2 * BTUH_FT2_PER_WM2,
  };
}

/** Quarter turns from the front, clockwise from above. */
const TURNS: Record<Side, number> = { front: 0, left: 1, back: 2, right: -1 };

/** The compass bearing a side of the house faces. */
export const bearingOf = ({ frontAzimuth }: House['site'], side: Side) =>
  frontAzimuth + TURNS[side] * RIGHT_ANGLE;

/** What reaches a wall, Btu/h·ft², apart by how it comes. `slant` is the cosine of the angle the beam meets it at. */
export type Falling = { beam: number; diffuse: number; slant: number };

const onFlat = ({ altitude, beam, sky }: Sunlight) =>
  beam * Math.sin(altitude * RADIANS_PER_DEGREE) + sky;

/** On a wall. It faces half the sky and half the ground, and both are taken as equally bright all over. */
export function onWall(
  light: Sunlight,
  { bearing, shade }: { bearing: number; shade: Shade },
  groundReflects: number,
): Falling {
  const facing =
    Math.cos(light.altitude * RADIANS_PER_DEGREE) *
    Math.cos((light.azimuth - bearing) * RADIANS_PER_DEGREE);
  const slant = Math.max(0, facing);
  return {
    slant,
    beam: slant > 0 ? light.beam * slant * sunlitShare(shade, light) : 0,
    diffuse: (light.sky * shade.sky + onFlat(light) * groundReflects) / 2,
  };
}

/** On a roof, taken as flat: both slopes of a gable together catch what the ground under them would. */
export const onRoof = (light: Sunlight): Falling => ({ beam: onFlat(light), diffuse: 0, slant: 1 });

/** The part of it that glass lets by, compared with a beam straight on. */
export const admitted = ({ beam, diffuse, slant }: Falling) =>
  (slant > 0 ? beam * Math.max(0, 1 - SLANT * (1 / slant - 1)) : 0) + diffuse * DIFFUSE_ADMITTED;
