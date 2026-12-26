import { type Answers, type House, questionsOf } from '@niagara/house';
import { doorId, type Inputs, usuallyShut } from '@niagara/physics';

// What a simulated house is given to live through. Everything else about the run comes from the house and the physics.

type Choice<T extends string> = { value: T; label: string };

/** The coldest and warmest hour of the day, °F. */
const WEATHER = {
  mild: { label: 'Mild, 33 to 43°', low: 33, high: 43 },
  cold: { label: 'Cold, 10 to 22°', low: 10, high: 22 },
  coldest: { label: 'Coldest, −10 to 2°', low: -10, high: 2 },
  spring: { label: 'Spring, 45 to 60°', low: 45, high: 60 },
} as const;
/** Degrees the thermostats are turned down overnight. */
const SETBACK = {
  none: { label: 'None', degrees: 0 },
  four: { label: '4°', degrees: 4 },
  eight: { label: '8°', degrees: 8 },
} as const;
const DOORS = {
  usual: { label: 'As usual' },
  open: { label: 'All open' },
  shut: { label: 'All closed' },
} as const;

const choices = <T extends string>(from: Record<T, { label: string }>) =>
  (Object.keys(from) as T[]).map((value): Choice<T> => ({ value, label: from[value].label }));

export const SCENARIO_CHOICES = {
  weather: choices(WEATHER),
  setback: choices(SETBACK),
  doors: choices(DOORS),
};

export type Scenario = {
  weather: keyof typeof WEATHER;
  setback: keyof typeof SETBACK;
  doors: keyof typeof DOORS;
  answers: Answers;
};
export const USUAL: Scenario = { weather: 'mild', setback: 'none', doors: 'usual', answers: {} };

/** What nobody has measured that changes how fast the house moves. */
export const timingQuestions = (house: House) =>
  questionsOf(house.id).filter((question) => question.about === 'time');

const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const WARMEST_HOUR = 15;
const NIGHT = { from: 22, to: 6 };

const hourOf = (minute: number) => (minute / MINUTES_PER_HOUR) % HOURS_PER_DAY;

/** The scenario as the loop asks for it. Minutes count from a midnight. */
export function inputsOf(house: House, { weather, setback, doors }: Scenario): Inputs {
  const { low, high } = WEATHER[weather];
  const { degrees } = SETBACK[setback];
  const everyDoor = new Set(house.doors.map((door) => doorId(door.between)));
  const shut = { usual: usuallyShut(house), open: new Set<string>(), shut: everyDoor }[doors];
  return {
    shut,
    valveOpen: () => null,
    outdoorF: (minute) => {
      const turn = (hourOf(minute) - WARMEST_HOUR) / HOURS_PER_DAY;
      return (low + high) / 2 + ((high - low) / 2) * Math.cos(2 * Math.PI * turn);
    },
    setpointF: (_, minute) => {
      const hour = hourOf(minute);
      const night = hour >= NIGHT.from || hour < NIGHT.to;
      return house.site.indoorF - (night ? degrees : 0);
    },
  };
}
