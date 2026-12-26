// Short ways to write the parts both houses repeat.
import {
  type AreaInput,
  type Opening,
  OUTDOORS,
  type Surface,
  type Wall,
} from '../../schema/area.ts';
import type { Door } from '../../schema/house.ts';
import type { Point, Side } from '../../schema/primitives.ts';

type Span = [from: number, to: number];
type WallInput = NonNullable<AreaInput['walls']>[number];

/** Roof area above each square foot of ceiling, from the 3D model. */
const ROOF_PER_CEILING = 1.235;

export const wall = (
  place: { side: Side; line: number; span: Span },
  height: number,
  construction: string,
  more: Partial<Pick<Wall, 'openings' | 'beyond'>> = {},
): WallInput => ({ ...place, height, construction, ...more });

export const window = (name: string, at: number, width: number, height: number): Opening => ({
  name,
  kind: 'window',
  construction: 'window',
  at,
  width,
  height,
});

export const outsideDoor = (name: string, at: number, width: number): Opening => ({
  name,
  kind: 'door',
  construction: 'door',
  at,
  width,
  height: 6.67,
});

export const door = (
  level: number,
  between: [string, string],
  line: [Point, Point],
  usually: Door['usually'],
): Door => ({ level, between, line, usually });

export const foamRoof = (ceilingFt2: number): Surface => ({
  kind: 'ceiling',
  construction: 'foam_roof',
  ft2: ceilingFt2 * ROOF_PER_CEILING,
  beyond: OUTDOORS,
});
export const atticCeiling = (ft2: number): Surface => ({
  kind: 'ceiling',
  construction: 'attic_ceiling',
  ft2,
  beyond: 'attic',
});
export const overBasement: Surface = {
  kind: 'floor',
  construction: 'first_floor',
  beyond: 'basement',
};

/** An area's own thermostat with one valve, which is how every heated area here works. */
export const thermostat = (area: string, name: string, circuit: 'cast_iron' | 'underfloor') => ({
  id: `${area}_thermostat`,
  name: `${name} thermostat`,
  valves: [{ id: `${area}_valve`, circuit }],
});

/** A cast-iron radiator nobody has measured: placed under its window, drawn four tubes deep and 26 in tall. */
export const unmeasured = (
  area: string,
  side: Side,
  at: Point,
  length: number,
): NonNullable<AreaInput['emitters']>[number] => ({
  kind: 'radiator',
  id: `${area}_radiator`,
  name: 'Radiator',
  valve: `${area}_valve`,
  wall: side,
  at,
  size: { length, height: 2.17, depth: 0.6 },
  rating: null,
});
