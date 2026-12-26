// The basement and the attic: air the house touches but nobody heats.
import type { AreaInput } from '../../schema/area.ts';
import { type Assumptions, BASEMENT_DEPTH_FT } from './assumptions.ts';
import { foundationLayers } from './constructions.ts';
import { concrete } from './materials.ts';

const SHELL = { width: 28.75, length: 41.67, wallThickness: 0.74 };
const FIRST_FLOOR_ABOVE_GRADE_FT = 3;
const FLOOR_FRAMING_FT = 0.75;
const MINUTES_PER_HOUR = 60;

export function basement(choice: Assumptions, airChanges: number): AreaInput {
  const depthFt = BASEMENT_DEPTH_FT[choice.basementDepth];
  const inside = (SHELL.width - 2 * SHELL.wallThickness) * (SHELL.length - 2 * SHELL.wallThickness);
  const volumeFt3 = inside * (depthFt + FIRST_FLOOR_ABOVE_GRADE_FT - FLOOR_FRAMING_FT);
  return {
    id: 'basement',
    name: 'Basement',
    kind: 'buffer',
    outline: null,
    volumeFt3,
    airCfm: (volumeFt3 * airChanges) / MINUTES_PER_HOUR,
    surfaces: [
      { kind: 'wall', construction: 'foundation', ft2: 384.2 },
      { kind: 'window', construction: 'window', ft2: 31.4 },
    ],
    ground: {
      floorFt2: SHELL.width * SHELL.length,
      perimeterFt: 2 * (SHELL.width + SHELL.length),
      depthFt,
      wallThicknessFt: SHELL.wallThickness,
      wall: foundationLayers(choice),
      floor: [concrete(4)],
    },
  };
}

/** Open to outdoor air, behind the bedrooms. ASHRAE's natural ventilation: 0.1 cfm per ft² of ceiling. */
export const attic = (roofFt2: number, ceilingFt2: number): AreaInput => ({
  id: 'attic',
  name: 'Attic',
  kind: 'buffer',
  outline: null,
  volumeFt3: ceilingFt2 * 4,
  airCfm: 0.1 * ceilingFt2,
  rooms: [{ name: 'Attic', level: 2, at: [4.4, 40.2] }],
  surfaces: [{ kind: 'ceiling', construction: 'bare_roof', ft2: roofFt2 }],
});
