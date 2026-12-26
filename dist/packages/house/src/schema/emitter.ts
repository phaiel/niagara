import { z } from 'zod';
import { Feet, Id, Point, Rect, Side } from './primitives.ts';

/** How a radiator's output is known. */
export const Rating = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('sections'),
    pattern: z.enum(['column', 'tube']),
    /** Columns or tubes across one section. */
    count: z.number().int().positive(),
    heightIn: z.number().positive(),
    sections: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('watts'),
    /** EN 442: 70 °C mean water, 20 °C room. */
    wattsAtDt50: z.number().positive(),
    exponent: z.number().positive(),
  }),
  z.object({
    type: z.literal('per_foot'),
    /** I=B=R: 180 °F water, 65 °F air. */
    btuhPerFt: z.number().positive(),
    lengthFt: Feet,
    exponent: z.number().positive(),
  }),
]);

const shared = {
  id: Id,
  name: z.string(),
  /** The zone valve that feeds it; null while nobody knows. */
  valve: Id.nullable(),
};

export const Radiator = z.object({
  ...shared,
  kind: z.literal('radiator'),
  wall: Side,
  /** Middle of the radiator. */
  at: Point,
  size: z.object({ length: Feet, height: Feet, depth: Feet }),
  /** Null until someone measures it. */
  rating: Rating.nullable(),
});

export const WarmFloor = z.object({
  ...shared,
  kind: z.literal('floor'),
  build: z.enum(['warmboard', 'mortar_bed']),
  panels: z.array(Rect).min(1),
  /** The part nothing stands on; all of it when not given. */
  open: z.array(Rect).optional(),
  tubesAlong: z.enum(['width', 'depth']),
});

export const Emitter = z.discriminatedUnion('kind', [Radiator, WarmFloor]);

export type Rating = z.infer<typeof Rating>;
export type Radiator = z.infer<typeof Radiator>;
export type WarmFloor = z.infer<typeof WarmFloor>;
export type Emitter = z.infer<typeof Emitter>;
