// The temperature scale: blue below the target, white at it, orange above. The same step anywhere is the same change.

/** Degrees from the target to either end of the scale. */
export const HALF_RANGE_F = 8;

export type Rgb = [number, number, number];
export type Scale = { cold: Rgb; middle: Rgb; hot: Rgb };

const HEX = 16;
const SHORT = 3;
const MAX = 255;

export function parseHex(hex: string): Rgb {
  const given = hex.trim().replace('#', '');
  // A minified theme shortens #ffffff to #fff.
  const digits = given.length === SHORT ? given.replace(/./g, '$&$&') : given;
  const channel = (i: number) => Number.parseInt(digits.slice(2 * i, 2 * i + 2), HEX);
  return [channel(0), channel(1), channel(2)];
}

/** The scale's colors as the theme gives them. */
export function themeScale(): Scale {
  const theme = getComputedStyle(document.documentElement);
  const read = (name: string) => parseHex(theme.getPropertyValue(name));
  return { cold: read('--cool'), middle: read('--paper'), hot: read('--heat') };
}

export function colorOf(offF: number, { cold, middle, hot }: Scale): Rgb {
  const share = Math.min(1, Math.abs(offF) / HALF_RANGE_F);
  const end = offF < 0 ? cold : hot;
  const mix = (i: 0 | 1 | 2) =>
    Math.min(MAX, Math.max(0, Math.round(middle[i] + (end[i] - middle[i]) * share)));
  return [mix(0), mix(1), mix(2)];
}
