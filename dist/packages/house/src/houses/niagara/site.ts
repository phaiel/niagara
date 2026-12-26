/** Lakewood, Ohio, facing just south of east. */
export const SITE = {
  frontAzimuth: 91,
  designOutdoorF: -10, // the coldest the owner has seen; ASHRAE's 99.6% day for Cleveland is about 2
  groundF: 51,
  indoorF: 68,
};

/** People, cooking, lights and appliances: most of it where people live. */
export const GAINS = { btuh: 3000, shares: { living: 0.6 } };

export const STAIRWELL = { from: 'laundry', to: 'stairs', width: 3 };

/** Viessmann's own figures at 15:04. One mild day: replace it with a longer, colder stretch when there is one. */
export const READING = {
  date: '2026-12-21',
  gasM3: 5,
  hours: 15.07,
  btuPerM3: 36_600,
  efficiency: 0.95, // condensing, at 109 °F supply
  outdoorF: 38,
  indoorF: 69,
  gainsBtuh: 4800, // 3,000 from people and appliances, 1,800 of sun
};
