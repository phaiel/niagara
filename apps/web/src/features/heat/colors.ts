// The temperature scale: blue below the target, the paper color at it, orange above. The same step anywhere is the same change.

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

const RGB = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/;

/** A used color, as the browser resolves it: `rgb(43, 134, 227)`, or a hex value from the theme. */
export function parseRgb(color: string): Rgb {
  const given = color.trim();
  if (given.startsWith('#')) return parseHex(given);
  const hit = given.match(RGB);
  if (!hit?.[1] || !hit[2] || !hit[3]) throw new Error(`Not an RGB color: ${color}`);
  return [Number(hit[1]), Number(hit[2]), Number(hit[3])];
}

/** The color a theme token actually paints, after light or dark is chosen. */
function used(name: string): Rgb {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return parseRgb(color);
}

/** The scale's colors as the theme gives them. `scheme` is the page's current light or dark. */
export function themeScale(scheme: 'light' | 'dark'): Scale {
  if (scheme !== 'light' && scheme !== 'dark') throw new Error(`Unknown scheme ${scheme}`);
  return { cold: used('--cool'), middle: used('--paper'), hot: used('--heat') };
}

export function colorOf(offF: number, { cold, middle, hot }: Scale): Rgb {
  const share = Math.min(1, Math.abs(offF) / HALF_RANGE_F);
  const end = offF < 0 ? cold : hot;
  const mix = (i: 0 | 1 | 2) =>
    Math.min(MAX, Math.max(0, Math.round(middle[i] + (end[i] - middle[i]) * share)));
  return [mix(0), mix(1), mix(2)];
}
