import { z } from 'zod';

// What walls, roofs and floors are made of. R in h·ft²·°F/Btu, U in Btu/h·ft²·°F.

/** One layer: a plain resistance, or a framed cavity with studs or joists across it. */
export const Layer = z.union([
  z.object({ name: z.string(), r: z.number().nonnegative() }),
  z.object({
    name: z.string(),
    cavityR: z.number().nonnegative(),
    studR: z.number().positive(),
    /** Share of the area that is wood. */
    framing: z.number().min(0).max(1),
  }),
]);

export const Construction = z.union([
  z.object({
    name: z.string(),
    layers: z.array(Layer).min(1),
    /** Both air films together. */
    filmsR: z.number().nonnegative(),
    /** Measured loss over calculated loss, where walls like this have been measured. */
    measuredShare: z.number().positive().default(1),
  }),
  z.object({ name: z.string(), u: z.number().positive() }),
]);

export type Layer = z.infer<typeof Layer>;
export type Construction = z.infer<typeof Construction>;
