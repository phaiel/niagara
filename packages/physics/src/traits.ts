import type { Emitter, House } from '@niagara/house';

// What a house's own readings can teach. A trait multiplies one thing the house files leave uncertain: at 1 the house is
// as described. What somebody has measured has no trait, so tuning can never talk it out of a rated radiator.

export type Trait = {
  id: string;
  label: string;
  /** How far off the description may well be: one standard deviation of the trait's logarithm. */
  spread: number;
};

/** The traits that are not 1, by id. Plain data: this is what a tuning stores. */
export type Traits = Readonly<Record<string, number>>;

export const HOUSE_TRAITS = {
  /** Every way out of the house together, as the boiler reading scales them. */
  heatLoss: 'heat_loss',
  /** What rooms, walls and floors store. */
  heatHeld: 'heat_held',
  /** People, cooking, lights and appliances. */
  gains: 'gains',
  /** Through the glass: its type, dirt, screens, curtains and trees. */
  sun: 'sun',
} as const;

const HOUSE_WIDE: Trait[] = [
  { id: HOUSE_TRAITS.heatLoss, label: 'Heat loss', spread: 0.3 },
  { id: HOUSE_TRAITS.heatHeld, label: 'Heat held', spread: 0.3 },
  { id: HOUSE_TRAITS.gains, label: 'People and appliances', spread: 0.3 },
  { id: HOUSE_TRAITS.sun, label: 'Sun', spread: 0.4 },
];
/** A radiator nobody has measured could be half or twice its guessed size. A floor's build is known, its covering is not. */
const EMITTER_SPREAD = { radiator: 0.5, floor: 0.2 } as const;

const outputTrait = (emitter: Emitter) => `${emitter.id}.output`;

/** Nothing would show the effect of an emitter that no known valve feeds. */
const teaches = (emitter: Emitter) =>
  emitter.valve !== null && (emitter.kind === 'floor' || emitter.rating === null);

/** Everything about a house that its readings can teach, worked out from what is in it. */
export const traitsOf = ({ areas }: House): Trait[] => [
  ...HOUSE_WIDE,
  ...areas.flatMap((area) =>
    area.emitters.filter(teaches).map((emitter) => ({
      id: outputTrait(emitter),
      label: `${area.name} ${emitter.kind}`,
      spread: EMITTER_SPREAD[emitter.kind],
    })),
  ),
];

export const traitValue = (traits: Traits, id: string) => traits[id] ?? 1;

/** An emitter's, or 1 when it has none: a tuning of one house may name an emitter that another has measured. */
export const outputFactor = (traits: Traits, emitter: Emitter) =>
  teaches(emitter) ? traitValue(traits, outputTrait(emitter)) : 1;
