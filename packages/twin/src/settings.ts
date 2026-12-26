// How a house is compared with its model and tuned to match.

export const MINUTES_PER_DAY = 1440;
export const MS_PER_MINUTE = 60_000;

/** A source may miss this many reports before what it said between them counts as unknown. */
export const MISSED_REPORTS = 5;
/** A day counts when everything that drives the house was known for this share of it. */
export const KNOWN_SHARE = 0.95;
/** Below this a pump is off, and its pipe says nothing about the water a circuit gets. */
export const MIN_FLOW_GPM = 0.1;

/** Days run before the first one compared: the walls forget where they started. */
export const LEAD_DAYS = 2;
/** Days learned from: enough weather to tell traits apart, recent enough to be this season's. */
export const TRAIN_DAYS = { min: 7, max: 21 } as const;
/** The latest days, kept from the tuner and used only to judge it. */
export const TEST_DAYS = 3;
/** Days of readings to look through: all of the above, with some to spare for days that cannot be used. */
export const LOOK_BACK_DAYS = 35;

/** Rooms are compared this often: they change little in between. */
export const COMPARE_EVERY_MIN = 30;
/** Metered heat is compared over stretches this long, so one valve's timing does not matter. */
export const HEAT_STRETCH_MIN = 360;

/** What counts as being equally far off: a degree in the rooms, a tenth of the heat. */
export const TOLERANCE = { roomsF: 1, heat: 0.1 } as const;
/** A tuning replaces the one in use only when it is better than it by this share, on days it never saw. */
export const BETTER_BY = 0.1;

/** How far readings are first taken to stray from a good model, and the closest they are ever taken to come. */
export const STRAY = {
  room: { first: 0.5, least: 0.2 },
  heat: { first: 0.05, least: 0.02 },
} as const;
/** Misses that follow one another are not separate evidence. This is the most alike that they are taken to be. */
export const MOST_ALIKE = 0.98;
/** No model this simple is right to better than this share, however many readings agree with it. */
export const MODEL_ERROR = 0.04;
/** Ranges cover the true value nine times in ten: this many standard deviations either side. */
export const RANGE_DEVIATIONS = 1.645;

export const FIT = {
  /** Change of a trait's logarithm used to see what it does. Small, since a replay has no switching of its own to hide. */
  nudge: 0.002,
  /** Done when no trait would move by more than this. */
  settled: 0.005,
  maxRounds: 12,
  /** Levenberg and Marquardt: how much a step is held back, and how that changes after a good or bad one. */
  damping: { first: 0.01, eased: 0.2, raised: 8 },
  /** Misses beyond this many deviations count in proportion, not squared, so an open window cannot rule (Huber). */
  outlier: 1.345,
} as const;
