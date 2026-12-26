import type { Area, House, Rect } from '@niagara/house';

const rectFt2 = ([x0, d0, x1, d1]: Rect) => (x1 - x0) * (d1 - d0);

export const rectsFt2 = (rects: Rect[]): number => rects.reduce((sum, r) => sum + rectFt2(r), 0);

export function ceilingFt(house: House, level: number): number {
  const floor = house.floors.find((f) => f.level === level);
  if (!floor) throw new Error(`${house.id} has no level ${level}`);
  return floor.ceilingFt;
}

export function areaVolume(house: House, area: Area): { floorFt2: number; ft3: number } {
  if (!area.outline) return { floorFt2: 0, ft3: area.volumeFt3 ?? 0 };
  const floorFt2 = rectsFt2(area.outline.rects);
  return { floorFt2, ft3: area.volumeFt3 ?? floorFt2 * ceilingFt(house, area.outline.level) };
}
