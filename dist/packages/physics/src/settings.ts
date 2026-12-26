// How heat moves inside the house. Nothing here has been measured in this house; each line says where it comes from.

export const PLAN_CELL_FT = 0.5;

/** Btu/h·°F between neighbouring cells of one area: the doorway formula with no frame to narrow it, at a few °F. */
export const MIXING = 2500;
/** Btu/h·ft²·°F: plaster, air space, plaster. */
export const PARTITION_U = 0.33;
/** Btu/h·ft²·°F: plaster ceiling, joist space, wood floor. */
export const FLOOR_U = 0.25;

export const DOORWAY = {
  /** Two-way buoyant flow, Q ~ Cd·W·H^1.5·ΔT^1.5 (Brown and Solvason); measured doorways give a Cd of 0.33 to 0.6. */
  discharge: 0.6,
  heightFt: 6.67,
  /** Btu/h for each unit of Cd·W·H^1.5·ΔT^1.5, in feet and °F, with air near 68 °F. */
  airflow: 5.33,
  /** Btu/h·°F through a shut door: about 8 through the slab and 12 with the air that slips around it. */
  shut: 20,
} as const;

/** Share of a radiator's heat that reaches its whole area at once; the rest starts beside the radiator. */
export const SPREAD_SHARE = 0.5;

export const SOLVE = { maxSteps: 200, toleranceF: 0.001 } as const;
