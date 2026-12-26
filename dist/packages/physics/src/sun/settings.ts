// Sunlight on a house. Shares are of 1; angles are in degrees.

/** Watts on a square metre as Btu/h on a square foot. */
export const BTUH_FT2_PER_WM2 = 0.317;

/** Glass lets less through at a slant: 1 − b(1/cos θ − 1), with ASHRAE's b for clear glass. */
export const SLANT = 0.05;
/** The same, averaged over light from everywhere: 0.78 of 0.86 (ASHRAE Fundamentals ch. 15, clear glass). */
export const DIFFUSE_ADMITTED = 0.9;

/** Of the sun that comes in, the share that warms air and furniture; the rest lands on walls and floors (ISO 52016-1). */
export const SUN_TO_AIR = 0.1;

/** How much cooler a roof runs for facing the whole sky (ASHRAE's sol-air temperature). Counted while the sun is out. */
export const SKY_COOLING_F = 7;
