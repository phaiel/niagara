import type { GroundContact } from '@niagara/house';
import { resistance } from './resistance.ts';

// ISO 13370:2007, clause 9.3: a basement's steady heat flow into the ground, floor and buried walls. It describes
// flow over months, so it belongs with the year's average temperature and not with today's weather.

const M_PER_FT = 0.3048;
const M2K_PER_W = 0.17611; // from one h·ft²·°F/Btu
const BTUH_PER_F = 1.8956; // from one W/K
const CLAY_W_PER_MK = 1.5;
const FILM = { insideWall: 0.13, insideFloor: 0.17, outside: 0.04 };
const INSULATED_FLOOR = 0.457; // the standard's coefficient of B′

const equivalentThickness = (filmsR: number, r: number) => CLAY_W_PER_MK * (filmsR + r * M2K_PER_W);

function floorU(width: number, thickness: number, depth: number): number {
  const reach = thickness + depth / 2;
  if (reach >= width) return CLAY_W_PER_MK / (INSULATED_FLOOR * width + reach);
  const spread = Math.PI * width;
  return ((2 * CLAY_W_PER_MK) / (spread + reach)) * Math.log(spread / reach + 1);
}

function wallU(floorThickness: number, wallThickness: number, depth: number): number {
  const thickness = Math.min(floorThickness, wallThickness);
  return (
    ((2 * CLAY_W_PER_MK) / (Math.PI * depth)) *
    (1 + thickness / 2 / (thickness + depth)) *
    Math.log(depth / wallThickness + 1)
  );
}

/** Btu/h·°F between the basement and the ground. */
export function groundConductance(contact: GroundContact): number {
  const area = contact.floorFt2 * M_PER_FT ** 2;
  const perimeter = contact.perimeterFt * M_PER_FT;
  const depth = contact.depthFt * M_PER_FT;
  const floorThickness =
    contact.wallThicknessFt * M_PER_FT +
    equivalentThickness(FILM.insideFloor + FILM.outside, resistance(contact.floor));
  const wallThickness = equivalentThickness(
    FILM.insideWall + FILM.outside,
    resistance(contact.wall),
  );
  const width = area / (perimeter / 2);
  return (
    BTUH_PER_F *
    (area * floorU(width, floorThickness, depth) +
      depth * perimeter * wallU(floorThickness, wallThickness, depth))
  );
}
