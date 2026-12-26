// Resistances in h·ft²·°F/Btu: ASHRAE Handbook of Fundamentals, ch. 26, unless a line says otherwise.
import type { Layer } from '../../schema/construction.ts';

const perInch = (name: string, rPerInch: number) => (inches: number) =>
  ({ name, r: rPerInch * inches }) satisfies Layer;

const WOOD_R_PER_INCH = 1.25;

export const brick = perInch('Brick', 0.2);
export const drywall = perInch('Drywall', 0.9);
export const siding = perInch('Siding', 1.07);
export const boards = perInch('Boards', WOOD_R_PER_INCH);
export const concrete = perInch('Concrete', 0.08);
export const foam = perInch('Closed-cell foam', 6.5); // aged; fresh foam reads higher
export const airSpace: Layer = { name: 'Air space', r: 0.9 };
export const zipPanel: Layer = { name: 'ZIP R-6 panel', r: 6 };
export const shingles: Layer = { name: 'Shingles', r: 0.44 };
export const block: Layer = { name: 'Hollow concrete block, 8 in', r: 1.11 };

/** Studs, plates and headers take a quarter of a wall; joists and rafters a tenth of a ceiling. */
const STUD_SHARE = 0.25;
const JOIST_SHARE = 0.1;

export const studs = (name: string, inches: number, cavityR: number): Layer => ({
  name,
  cavityR,
  studR: WOOD_R_PER_INCH * inches,
  framing: STUD_SHARE,
});
export const joists = (name: string, inches: number, cavityR: number): Layer => ({
  name,
  cavityR,
  studR: WOOD_R_PER_INCH * inches,
  framing: JOIST_SHARE,
});

/** Air films, inside and outside together. */
export const FILMS_R = { wall: 0.85, insideWall: 1.36, ceiling: 1.22, roof: 0.78 };
