import type { Construction, Layer } from '../../schema/construction.ts';
import { type Assumptions, ATTIC_R, WINDOW_U, WOOD_WALL_R } from './assumptions.ts';
import {
  airSpace,
  block,
  boards,
  brick,
  concrete,
  drywall,
  FILMS_R,
  foam,
  joists,
  shingles,
  siding,
  studs,
  zipPanel,
} from './materials.ts';

const layered = (name: string, filmsR: number, layers: Layer[]): Construction => ({
  name,
  filmsR,
  layers,
  measuredShare: 1,
});

const FOUNDATIONS: Record<Assumptions['foundation'], Layer> = {
  block,
  concrete: concrete(8),
  brick: brick(12),
};
const BASEMENT_LININGS: Record<Assumptions['basementInsulation'], Layer[]> = {
  none: [],
  foam_2in: [foam(2)],
  foam_2in_and_batts: [foam(2), studs('Rockwool', 3.5, 15), drywall(0.5)],
};

export const foundationLayers = (choice: Assumptions) => [
  FOUNDATIONS[choice.foundation],
  ...BASEMENT_LININGS[choice.basementInsulation],
];

/** Everything both houses are made of. */
export const constructions = (choice: Assumptions) =>
  ({
    // Two wythes, furred and plastered. Solid brick loses 83% of its calculated heat (BRE 2014, 85 walls).
    brick: {
      ...layered('Brick wall', FILMS_R.wall, [brick(7.625), airSpace, drywall(0.5)]),
      measuredShare: 0.83,
    },
    siding: layered('Wood wall', FILMS_R.wall, [
      siding(0.75),
      boards(0.5),
      studs('Cavity', 3.5, WOOD_WALL_R[choice.woodWalls]),
      drywall(0.5),
    ]),
    new_siding: layered('New wood wall', FILMS_R.wall, [
      siding(0.75),
      zipPanel,
      studs('Rockwool', 3.5, 15),
      drywall(0.5),
    ]),
    window: { name: 'Window', u: WINDOW_U[choice.windows] },
    door: { name: 'Door', u: 0.4 },
    foam_roof: layered('Foam-insulated roof', FILMS_R.roof, [
      boards(0.75),
      shingles,
      joists('Closed-cell foam', 5, 32.5),
      drywall(0.5),
    ]),
    bare_roof: layered('Roof over the attic', FILMS_R.roof, [boards(0.75), shingles]),
    attic_ceiling: layered('Ceiling under the attic', FILMS_R.ceiling, [
      drywall(0.5),
      { name: 'Insulation', r: ATTIC_R[choice.atticInsulation] },
    ]),
    batt_ceiling: layered('Ceiling under the attic, batts', FILMS_R.ceiling, [
      drywall(0.5),
      joists('Fiberglass', 12, 38.4),
    ]),
    attic_wall: layered('Wall to the attic', FILMS_R.insideWall, [
      drywall(0.5),
      { name: 'Insulation', r: ATTIC_R[choice.atticInsulation] },
    ]),
    porch_deck: { name: 'Porch roof and floor', u: 0.3 }, // uninsulated, over a void
    new_porch_floor: { name: 'Insulated porch floor', u: 0.05 }, // R-19, assumed
    first_floor: { name: 'Floor over the basement', u: 0.25 }, // boards and joists, no insulation
    foundation: layered('Foundation above grade', FILMS_R.wall, foundationLayers(choice)),
  }) satisfies Record<string, Construction>;
