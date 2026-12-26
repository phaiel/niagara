import type { Area } from '@niagara/house';
import { type AreaFlows, designOutput, type HeatPath, rectsFt2 } from '@niagara/physics';
import { btuh, heat } from '../../format.ts';
import type { HeatPicture } from './useHeat.ts';

export type LayerId = 'temperature' | 'loss' | 'supply';

export const LAYERS: { value: LayerId; label: string }[] = [
  { value: 'temperature', label: 'Temperature' },
  { value: 'loss', label: 'Heat loss' },
  { value: 'supply', label: 'Heat supply' },
];

const PERCENT = 100;
/** Btu/h·ft² drawn at full strength. */
const FULL_LOSS = 60;

const sum = (values: Iterable<number>) => [...values].reduce((total, v) => total + v, 0);

/** Everything that leaves an area for outdoors, the ground or an unheated buffer. */
export function lossOf(flows: AreaFlows | undefined, buffers: ReadonlySet<string>): number {
  if (!flows) return 0;
  const toBuffers = [...flows.areas].flatMap(([id, amount]) => (buffers.has(id) ? [amount] : []));
  return sum(flows.outdoors.values()) + sum(toBuffers);
}

const tint = (color: string, share: number) =>
  `color-mix(in oklab, var(${color}) ${Math.round(Math.min(1, Math.max(0, share)) * PERCENT)}%, var(--paper))`;

export type SupplyCheck = { needed: number; available: number | null };

export function supplyOf({ model, state }: HeatPicture, area: Area): SupplyCheck | null {
  const needed = state.heat.get(area.id);
  if (needed === undefined) return null;
  return { needed, available: designOutput(model.house, area) };
}

/** What a layer colors an area and writes in it. */
export function layerOf(
  layer: LayerId,
  picture: HeatPicture,
  buffers: ReadonlySet<string>,
  area: Area,
): { fill: string; lines: string[] } {
  switch (layer) {
    case 'temperature': {
      const needed = picture.state.heat.get(area.id);
      return { fill: 'transparent', lines: needed === undefined ? [] : [heat(needed), 'Btu/h'] };
    }
    case 'loss': {
      if (area.kind === 'buffer') return { fill: 'var(--fill)', lines: [] };
      const loss = lossOf(picture.flows.get(area.id), buffers);
      const ft2 = rectsFt2(area.outline?.rects ?? []);
      const big = area.use !== 'storage';
      return {
        fill: tint('--cool', loss / ft2 / FULL_LOSS),
        lines: big ? [heat(loss), 'Btu/h'] : [],
      };
    }
    case 'supply': {
      const supply = supplyOf(picture, area);
      if (!supply) return { fill: 'var(--fill)', lines: [] };
      if (supply.available === null) return { fill: 'var(--fill)', lines: ['–', 'No size'] };
      const used = supply.needed / supply.available;
      return {
        fill: tint('--heat', used / 2),
        lines: [heat(supply.available), `of ${btuh(supply.needed)}`],
      };
    }
  }
}

export const PART_NAMES: Record<HeatPath['part'], string> = {
  walls: 'Walls',
  openings: 'Windows and doors',
  ceiling: 'Ceiling',
  floor: 'Floor',
  air: 'Air leakage',
  ground: 'Ground',
};
