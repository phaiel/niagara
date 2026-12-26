import { z } from 'zod';

// Plan coordinates, in feet: x from the outer face of the left wall, d back from the street.

export const Id = z.string().regex(/^[a-z0-9_]+$/, 'lower_snake_case');
export const Feet = z.number().positive();

/** [x, d] */
export const Point = z.tuple([z.number(), z.number()]);
/** [x0, d0, x1, d1] */
export const Rect = z
  .tuple([z.number(), z.number(), z.number(), z.number()])
  .refine(([x0, d0, x1, d1]) => x1 > x0 && d1 > d0, 'corners in order: x0 < x1, d0 < d1');
export const Side = z.enum(['front', 'back', 'left', 'right']);

export type Point = z.infer<typeof Point>;
export type Rect = z.infer<typeof Rect>;
export type Side = z.infer<typeof Side>;
