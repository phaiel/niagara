// What a spot feels like. Half is the air; the other half is what the spot sees (operative temperature, ASHRAE 55).

export const COMFORT = {
  airShare: 0.5,
  /** Of what a spot sees, the share that is walls, windows and radiators; ceiling and floor share the rest. */
  wallsShare: 0.5,
  sightRays: 72,
  /** Height of a seated body above the floor. */
  seatedFt: 2,
  /** Still air against a wall, h·ft²·°F/Btu: it sets how cold the wall's face gets. */
  filmR: 0.68,
  /** Differences inside a room shrink with this power of the difference to outdoors: plumes go as heat^(2/3). */
  airExponent: 0.67,
  /** The picture is smoothed by a Gaussian this wide, which stops at walls. */
  softenFt: 1.25,
} as const;
