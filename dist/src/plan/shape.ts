import type { Area, House, Point } from '@niagara/house';

// On screen the street is at the bottom, so y is minus the distance back from it.

const MARGIN_FT = 1.2;

export const polyline = (points: Point[]) => points.map(([x, d]) => `${x},${-d}`).join(' ');

/** The outline as one shape. Its rectangles touch, so filling them together leaves no seam. */
export const outlinePath = ({ outline }: Area) =>
  (outline?.rects ?? []).map(([x0, d0, x1, d1]) => `M${x0} ${-d0}H${x1}V${-d1}H${x0}Z`).join('');

/** The same frame for every floor, so that rooms line up with what is above and below them. */
export function boundsOf({ areas }: House) {
  const rects = areas.flatMap((a) => a.outline?.rects ?? []);
  const left = Math.min(...rects.map(([x0]) => x0)) - MARGIN_FT;
  const right = Math.max(...rects.map(([, , x1]) => x1)) + MARGIN_FT;
  const front = Math.min(...rects.map(([, d0]) => d0)) - MARGIN_FT;
  const back = Math.max(...rects.map(([, , , d1]) => d1)) + MARGIN_FT;
  return { x: left, y: -back, width: right - left, height: back - front };
}
