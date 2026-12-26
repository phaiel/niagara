import { MINUTES_PER_HOUR } from '@niagara/basics';
import { type Area, type House, OUTDOORS, type Wall } from '@niagara/house';
import { AIR_BTU_PER_FT3_F } from '../constants.ts';
import { areaVolume } from '../plan/size.ts';
import { groundConductance } from './ground.ts';
import { uValue } from './resistance.ts';

/** Deep soil, at the year's average temperature. */
export const GROUND = 'ground';

export type Part = 'walls' | 'openings' | 'ceiling' | 'floor' | 'air' | 'ground';

/** One way heat leaves an area: how freely, and to where. */
export type HeatPath = {
  area: string;
  /** Another area's id, `outdoors` or `ground`. */
  beyond: string;
  part: Part;
  /** Btu/h·°F */
  ua: number;
  /** Which stretch of which wall; the whole area when not given. */
  place?: Pick<Wall, 'side' | 'span'>;
  /** The wall or opening, as `area.wall.opening`. */
  surface?: string;
  /** What stands in the way, for the heat it stores. Air has nothing. */
  through?: { construction: string; ft2: number };
};

const SURFACE_PARTS = {
  ceiling: 'ceiling',
  floor: 'floor',
  wall: 'walls',
  window: 'openings',
} as const;

type Lookup = (construction: string) => number;

function wallPaths(area: Area, wall: Wall, u: Lookup): HeatPath[] {
  const from = { area: area.id, beyond: wall.beyond };
  const openings = wall.openings.map((opening): HeatPath => {
    const half = opening.width / 2;
    return {
      ...from,
      part: 'openings',
      ua: opening.width * opening.height * u(opening.construction),
      through: { construction: opening.construction, ft2: opening.width * opening.height },
      place: { side: wall.side, span: [opening.at - half, opening.at + half] },
      surface: `${area.id}.${wall.id}.${opening.id}`,
    };
  });
  const [start, end] = wall.span;
  const cut = wall.openings.reduce((sum, o) => sum + o.width * o.height, 0);
  const ft2 = (end - start) * wall.height - cut;
  const solid: HeatPath = {
    ...from,
    part: 'walls',
    ua: ft2 * u(wall.construction),
    place: { side: wall.side, span: wall.span },
    surface: `${area.id}.${wall.id}`,
    through: { construction: wall.construction, ft2 },
  };
  return [solid, ...openings];
}

function areaPaths(house: House, area: Area, u: Lookup): HeatPath[] {
  const outlineFt2 = areaVolume(house, area).floorFt2;
  const surfaces = area.surfaces.map(
    (surface): HeatPath => ({
      area: area.id,
      beyond: surface.beyond,
      part: SURFACE_PARTS[surface.kind],
      ua: (surface.ft2 ?? outlineFt2) * u(surface.construction),
      through: { construction: surface.construction, ft2: surface.ft2 ?? outlineFt2 },
    }),
  );
  const hourly =
    area.airCfm === undefined
      ? areaVolume(house, area).ft3 * house.airChanges
      : area.airCfm * MINUTES_PER_HOUR;
  const air: HeatPath = {
    area: area.id,
    beyond: OUTDOORS,
    part: 'air',
    ua: hourly * AIR_BTU_PER_FT3_F,
  };
  const ground: HeatPath[] = area.ground
    ? [{ area: area.id, beyond: GROUND, part: 'ground', ua: groundConductance(area.ground) }]
    : [];
  return [...area.walls.flatMap((wall) => wallPaths(area, wall, u)), ...surfaces, air, ...ground];
}

/** Every heat path through the envelope, as the drawings and tables give it. */
export function heatPaths(house: House): HeatPath[] {
  const u: Lookup = (id) => {
    const construction = house.constructions[id];
    if (!construction) throw new Error(`Unknown construction ${id}`);
    return uValue(construction);
  };
  return house.areas.flatMap((area) => areaPaths(house, area, u));
}
