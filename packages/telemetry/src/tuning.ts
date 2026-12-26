// What the readings have taught about the house. Written by the server every night and never changed afterwards.
import { z } from 'zod';

/** One trait's value and the range it is nine times in ten within. `id` is from the physics' `traitsOf`. */
export const TunedTrait = z.object({
  id: z.string(),
  value: z.number().positive(),
  low: z.number().positive(),
  high: z.number().positive(),
});

/** How far a model was off over the days it was tested on. */
export const Accuracy = z.object({
  /** Typical miss of a room's temperature, °F. */
  roomsF: z.number(),
  /** Typical miss of the metered heat, as a share of it; null while nothing meters it. */
  heat: z.number().nullable(),
});

/** One night's attempt. It learned from the days before `testedFrom` and was judged on those after. */
export const Trial = z.object({
  trainedFrom: z.iso.datetime(),
  testedFrom: z.iso.datetime(),
  testedTo: z.iso.datetime(),
  traits: z.array(TunedTrait),
  /** What was in use when it was made, on the same days. */
  before: Accuracy,
  after: Accuracy,
  /** Whether it was better enough to take over. */
  adopted: z.boolean(),
});

export const Tuning = z.object({
  /** What the house's model uses now; null while it is as described. */
  current: Trial.nullable(),
  /** The latest trials, newest first. */
  trials: z.array(Trial),
  /** Days of readings good enough to learn from, and how many it takes. Null until they have been counted. */
  days: z.object({ usable: z.number().int(), needed: z.number().int() }).nullable(),
});

export type TunedTrait = z.infer<typeof TunedTrait>;
export type Accuracy = z.infer<typeof Accuracy>;
export type Trial = z.infer<typeof Trial>;
export type Tuning = z.infer<typeof Tuning>;
