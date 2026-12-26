import exported from '../generated/houses.json' with { type: 'json' };
import type { ExportedHouse, House, Question } from '../generated/types.ts';

export type {
  Area,
  Boiler,
  Circuit,
  Construction,
  Device,
  Door,
  Emitter,
  EnergyReading,
  Floor,
  GroundContact,
  Holding,
  House,
  Layer,
  Opening,
  Point,
  Question,
  Radiator,
  Rating,
  Rect,
  Side,
  Wall,
  WarmFloor,
} from '../generated/types.ts';

/** What is on the far side of an outside surface; anywhere else it is an area's id. */
export const OUTDOORS = 'outdoors';

/** Lakewood keeps Eastern time, including daylight saving. */
export const HOUSE_ZONE = 'America/New_York';

/** Answers to a house's open questions, by question. One left out keeps the answer in use. */
export type Answers = Readonly<Record<string, string>>;

// Nickel checked every value against the shapes these types come from. TypeScript sees only text and numbers in JSON.
const EXPORTED = exported as unknown as ExportedHouse[];

type Change = Question['options'][number]['changes'][number];
type Tree = Record<string | number, unknown>;

function apply(house: House, { path, value }: Change): void {
  const last = path.at(-1);
  if (last === undefined) throw new Error('A change needs a place');
  const parent = path.slice(0, -1).reduce((at, step) => at[step] as Tree, house as unknown as Tree);
  parent[last] = value;
}

function answered({ house, questions }: ExportedHouse, answers: Answers): House {
  const changes = questions.flatMap(({ id, options }) => {
    const answer = answers[id] ?? options[0]?.id;
    const option = options.find((o) => o.id === answer);
    if (!option) throw new Error(`${id} has no answer called ${answer}`);
    return option.changes;
  });
  const changed = structuredClone(house);
  for (const change of changes) apply(changed, change);
  return changed;
}

/** Every house in the app, under any answers to what nobody has measured. */
export const houses = (answers: Answers = {}): House[] =>
  EXPORTED.map((entry) => answered(entry, answers));

/** The house with this id. There is no carrying on without it. */
export function houseCalled(id: string, answers: Answers = {}): House {
  const house = houses(answers).find((h) => h.id === id);
  if (!house) throw new Error(`No house called ${id}`);
  return house;
}

/** The house that stands, the one readings come from. */
export function builtHouse(answers: Answers = {}): House {
  const house = houses(answers).find((h) => h.built);
  if (!house) throw new Error('No house is built, so there is nothing to monitor');
  return house;
}

/** What is still open about a house. A question the house has settled is not among them. */
export const questionsOf = (houseId: string): Question[] =>
  EXPORTED.find(({ house }) => house.id === houseId)?.questions ?? [];
