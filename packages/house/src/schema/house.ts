import { z } from 'zod';
import { Area, OUTDOORS } from './area.ts';
import { Construction } from './construction.ts';
import { Plant } from './plant.ts';
import { Feet, Id, Point, Rect } from './primitives.ts';
import { problemsIn } from './rules.ts';

export const Door = z.object({
  between: z.tuple([Id, Id]),
  level: z.number().int(),
  line: z.tuple([Point, Point]),
  usually: z.enum(['open', 'closed']),
});

/** One storey. Areas must cover the inside of it exactly. */
export const Floor = z.object({
  level: z.number().int(),
  name: z.string(),
  ceilingFt: Feet,
  inside: z.array(Rect).min(1),
});

export const EnergyReading = z.object({
  date: z.iso.date(),
  gasM3: z.number().positive(),
  hours: z.number().positive(),
  btuPerM3: z.number().positive(),
  efficiency: z.number().min(0).max(1),
  outdoorF: z.number(),
  indoorF: z.number(),
  /** People, appliances and sun over the same hours. */
  gainsBtuh: z.number(),
});

export const House = z
  .object({
    id: Id,
    name: z.string(),
    /** True for the house that stands today; a planned house has no live readings. */
    built: z.boolean(),
    site: z.object({
      /** Compass bearing the street side faces. */
      frontAzimuth: z.number(),
      designOutdoorF: z.number(),
      /** Deep ground: about the year's average air temperature. */
      groundF: z.number(),
      indoorF: z.number(),
    }),
    floors: z.array(Floor).min(1),
    /** Whole-house air changes per hour on the design day. */
    airChanges: z.number().positive(),
    /** People, cooking, lights and appliances. Shares name an area; the rest goes by floor area. */
    gains: z.object({ btuh: z.number(), shares: z.record(Id, z.number()) }),
    /** What the boiler burned over a known stretch of weather: the check on everything calculated. */
    reading: EnergyReading.nullable(),
    constructions: z.record(Id, Construction),
    areas: z.array(Area).min(1),
    doors: z.array(Door),
    /** Air climbs through a stairwell; `width` is the opening's. */
    stairwell: z.object({ from: Id, to: Id, width: Feet }).nullable(),
    plant: Plant,
  })
  .superRefine((house, ctx) => {
    for (const message of problemsIn(house)) ctx.addIssue({ code: 'custom', message });
  });

export { OUTDOORS };
export type Door = z.infer<typeof Door>;
export type Floor = z.infer<typeof Floor>;
export type EnergyReading = z.infer<typeof EnergyReading>;
export type House = z.infer<typeof House>;
export type HouseInput = z.input<typeof House>;
