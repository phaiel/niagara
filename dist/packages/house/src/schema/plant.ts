import { z } from 'zod';
import { Id } from './primitives.ts';

export const Device = z.object({ id: Id, name: z.string(), model: z.string().optional() });

/** One loop of water: from the separator, through a pump, to a manifold of zone valves and back. */
export const Circuit = z.object({
  id: Id,
  name: z.string(),
  pump: Device,
  /** Blends the water down for floors. */
  mixing: Device.optional(),
  meter: Device,
  /** Design supply temperature and the drop across the emitters. */
  supplyF: z.number(),
  dropF: z.number().positive(),
});

export const Plant = z.object({
  boiler: Device,
  separator: Device,
  /** On the return, in order from the separator to the boiler. */
  filters: z.array(Device),
  circuits: z.array(Circuit).min(1),
});

export type Plant = z.infer<typeof Plant>;
export type Circuit = z.infer<typeof Circuit>;
export type Device = z.infer<typeof Device>;
