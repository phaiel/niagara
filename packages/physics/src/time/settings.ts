// How the house behaves in time. Capacities are Btu/°F, or Btu/ft²·°F where a constant is for an area.

/** Every system runs once a minute. EnergyPlus goes no finer for the same reason: nothing in a house is quicker. */
export const STEP_MIN = 1;

/** Air and furniture for each ft² of floor: 10,000 J/m²·K, ISO 52016-1 table B.17. */
export const CONTENTS = 0.489;

/**
 * The thickest piece a layer is cut into, as a share of how far a day's swing reaches into it. ISO 13786's concrete wall
 * comes out within 3% at this; whole, it would let through a fifth too little, over an hour early.
 */
export const PIECE_DEPTH = 0.35;

/** The outdoor share of the two air films, h·ft²·°F/Btu (ASHRAE, 15 mph wind); indoors it is half each. */
export const OUTSIDE_FILM_R = 0.17;

/** A basement floor's still air film, before the slab. */
export const SLAB_FILM_R = 0.61;

export const WATER_LB_PER_GAL = 8.33;
/** Btu/lb·°F */
export const IRON = 0.12;

const RADIATOR_POWER = 1.3;
/** Less heat needs less drop, by the inverse of the power that a radiator's output rises by. */
export const CURVE_POWER = 1 / RADIATOR_POWER;

/** A thermostat calls this far below its setpoint and stops as far above. Assumed. */
export const THERMOSTAT_SWING_F = 0.5;
/** A thermostat on a wall follows the room this slowly. Assumed. */
export const SENSOR_LAG_MIN = 10;
/** The burner aims to be back at its target in this long. Assumed. */
export const BURNER_RESPONSE_MIN = 5;
