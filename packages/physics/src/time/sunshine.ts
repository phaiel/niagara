import { OUTDOORS } from '@niagara/house';
import type { HeatPath } from '../envelope/heatPaths.ts';
import type { HeatModel } from '../model.ts';
import { SKY_COOLING_F, SUN_TO_AIR } from '../sun/settings.ts';
import { type Shade, shadeOf } from '../sun/shade.ts';
import { admitted, bearingOf, onRoof, onWall, type Sunlight } from '../sun/sunlight.ts';
import { HOUSE_TRAITS, traitValue } from '../traits.ts';
import type { System } from './controls.ts';
import type { Fabric } from './fabric.ts';
import { OUTSIDE_FILM_R } from './settings.ts';

// Where the sun lands. What comes through glass warms the room it enters; what a wall or roof takes in warms its outer
// face, which is the same as warmer air outside it (ASHRAE's sol-air temperature).

type Facing = { bearing: number; shade: Shade };
/** `ft2` is glass and frame, less what they keep out. */
type Glass = Facing & { room: number; ft2: number };
/** `warming` is °F at the outer face for each Btu/h·ft² that falls on it. A roof faces nowhere in particular. */
type Cladding = { warming: number; facing: Facing | null };

export type Sunfall = {
  glass: Glass[];
  /** By slab; null where no sun lands. */
  claddings: (Cladding | null)[];
  /** By slab: the share of the sun in the room at either end that lands on it. */
  shares: [near: number, far: number][];
  /** By area: the share left for its air. */
  toAir: number[];
};

function facingOf({ house }: HeatModel, { place, surface }: HeatPath): Facing | null {
  if (!(place && surface)) return null;
  return { bearing: bearingOf(house.site, place.side), shade: shadeOf(house.id, surface) };
}

function glassOf(model: HeatModel, path: HeatPath): Glass[] {
  const { house, traits } = model;
  const construction = house.constructions[path.through?.construction ?? ''];
  const facing = facingOf(model, path);
  if (path.beyond !== OUTDOORS || !facing || !path.through) return [];
  if (!(construction && 'u' in construction) || !construction.sunAdmitted) return [];
  const ft2 = path.through.ft2 * construction.sunAdmitted * traitValue(traits, HOUSE_TRAITS.sun);
  return [{ ...facing, ft2, room: house.areas.findIndex((a) => a.id === path.area) }];
}

function claddingOf(model: HeatModel, path: HeatPath | null): Cladding | null {
  const construction = model.house.constructions[path?.through?.construction ?? ''];
  if (path?.beyond !== OUTDOORS || !(construction && 'layers' in construction)) return null;
  const facing = facingOf(model, path);
  const sees = facing || path.part === 'ceiling';
  if (!(construction.sunAbsorbed && sees)) return null;
  return { warming: construction.sunAbsorbed * OUTSIDE_FILM_R, facing };
}

export function sunfallOf(model: HeatModel, { slabs }: Fabric): Sunfall {
  const around = model.house.areas.map((_, room) =>
    slabs.reduce((sum, s) => sum + (s.from === room || s.to === room ? s.ft2 : 0), 0),
  );
  const share = (place: number, ft2: number) => {
    const all = around[place];
    return all ? ((1 - SUN_TO_AIR) * ft2) / all : 0;
  };
  return {
    glass: model.paths.flatMap((path) => glassOf(model, path)),
    claddings: slabs.map((slab) => claddingOf(model, slab.path)),
    shares: slabs.map((slab) => [share(slab.from, slab.ft2), share(slab.to, slab.ft2)]),
    toAir: around.map((ft2) => (ft2 ? SUN_TO_AIR : 1)),
  };
}

function warmer({ warming, facing }: Cladding, light: Sunlight, groundReflects: number): number {
  const { beam, diffuse } = facing ? onWall(light, facing, groundReflects) : onRoof(light);
  const cooling = facing ? 0 : SKY_COOLING_F;
  return Math.max(0, warming * (beam + diffuse) - cooling);
}

/** What the sun is doing this minute: Btu/h into each area, and °F on the outer face of each slab. */
export const sunshine: System = ({ house, sunfall }, state, { sunlight }) => {
  const rooms = house.areas.map(() => 0);
  const light = sunlight(state.minute);
  if (light.beam + light.sky <= 0)
    return { sun: { rooms, outerF: sunfall.claddings.map(() => 0) } };
  const { groundReflects } = house.site;
  for (const glass of sunfall.glass)
    rooms[glass.room] =
      (rooms[glass.room] ?? 0) + glass.ft2 * admitted(onWall(light, glass, groundReflects));
  const outerF = sunfall.claddings.map((c) => (c ? warmer(c, light, groundReflects) : 0));
  return { sun: { rooms, outerF } };
};
