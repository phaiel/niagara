import { z } from 'zod';
import { Layer } from './construction.ts';
import { Emitter } from './emitter.ts';
import { Feet, Id, Point, Rect, Side } from './primitives.ts';

/** What is on the far side of a surface: another area's id, or one of these. */
export const OUTDOORS = 'outdoors';

export const Opening = z.object({
  name: z.string(),
  kind: z.enum(['window', 'door']),
  construction: Id,
  /** Middle, along the wall. */
  at: z.number(),
  width: Feet,
  height: Feet,
});

export const Wall = z.object({
  side: Side,
  /** Where the wall stands: d for front and back walls, x for left and right ones. */
  line: z.number(),
  span: z.tuple([z.number(), z.number()]).refine(([from, to]) => to > from, 'from < to'),
  /** Average, where a roof cuts the wall. */
  height: Feet,
  construction: Id,
  beyond: Id.default(OUTDOORS),
  openings: z.array(Opening).default([]),
});

/** A ceiling, roof, floor or foundation: anything with no place along a wall. Without an area it spans the outline. */
export const Surface = z.object({
  kind: z.enum(['ceiling', 'floor', 'wall', 'window']),
  construction: Id,
  ft2: z.number().positive().optional(),
  beyond: Id.default(OUTDOORS),
});

export const GroundContact = z.object({
  floorFt2: z.number().positive(),
  perimeterFt: Feet,
  depthFt: Feet,
  wallThicknessFt: Feet,
  wall: z.array(Layer).min(1),
  floor: z.array(Layer).min(1),
});

export const Thermostat = z.object({
  id: Id,
  name: z.string(),
  /** Where it hangs, once someone has placed it. */
  at: Point.nullable().default(null),
  valves: z.array(z.object({ id: Id, circuit: Id })).min(1),
});

/** A label on the plan. It holds nothing else. */
export const Room = z.object({ name: z.string(), at: Point, level: z.number().int() });

export const Drawing = z.object({
  /** Stubs of wall inside the area. */
  walls: z.array(z.tuple([Point, Point])).default([]),
  fixtures: z.array(z.array(Point).min(2)).default([]),
});

/** Space at one temperature. Heated areas have a thermostat; the rest find their own temperature. */
export const Area = z.object({
  id: Id,
  name: z.string(),
  /** Interior areas share the house's air leakage and people; buffers (basement, attic, sunroom) do not. */
  kind: z.enum(['interior', 'buffer']).default('interior'),
  use: z.enum(['living', 'sleeping', 'storage', 'passage']).default('living'),
  /** Its floor on the plan. Areas nobody walks through on the plan give a volume instead. */
  outline: z.object({ level: z.number().int(), rects: z.array(Rect).min(1) }).nullable(),
  volumeFt3: z.number().positive().optional(),
  /** Outdoor air, when not the house's own rate. */
  airCfm: z.number().nonnegative().optional(),
  rooms: z.array(Room).default([]),
  walls: z.array(Wall).default([]),
  surfaces: z.array(Surface).default([]),
  ground: GroundContact.optional(),
  thermostat: Thermostat.optional(),
  emitters: z.array(Emitter).default([]),
  drawing: Drawing.default({ walls: [], fixtures: [] }),
});

export type Opening = z.infer<typeof Opening>;
export type Wall = z.infer<typeof Wall>;
export type Surface = z.infer<typeof Surface>;
export type GroundContact = z.infer<typeof GroundContact>;
export type Thermostat = z.infer<typeof Thermostat>;
export type Area = z.infer<typeof Area>;
export type AreaInput = z.input<typeof Area>;
