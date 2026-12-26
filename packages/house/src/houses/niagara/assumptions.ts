// What nobody has measured yet, as named options. The first of each is the base case.

export const ASSUMPTIONS = {
  windows: ['double_clear', 'single', 'single_with_storm', 'double_low_e'],
  woodWalls: ['empty', 'partial_fill', 'r11_batt', 'dense_pack'],
  atticInsulation: ['none', 'r19', 'r30', 'r38', 'r49'],
  basementInsulation: ['none', 'foam_2in', 'foam_2in_and_batts'],
  foundation: ['block', 'concrete', 'brick'],
  basementDepth: ['shallow', 'full'],
} as const;

export type Assumptions = { [K in keyof typeof ASSUMPTIONS]: (typeof ASSUMPTIONS)[K][number] };

export const BASE: Assumptions = {
  windows: 'double_clear',
  woodWalls: 'empty',
  atticInsulation: 'none',
  basementInsulation: 'none',
  foundation: 'block',
  basementDepth: 'shallow',
};

export const WINDOW_U = {
  single: 0.89,
  single_with_storm: 0.5,
  double_clear: 0.49,
  double_low_e: 0.3,
};
export const WOOD_WALL_R = { empty: 1, partial_fill: 6, r11_batt: 11, dense_pack: 13 };
export const ATTIC_R = { none: 0, r19: 19, r30: 30, r38: 38, r49: 49 };
/** Below outside grade: down five stair risers, or seven clear feet under the joists. */
export const BASEMENT_DEPTH_FT = { shallow: 3, full: 4.75 };
