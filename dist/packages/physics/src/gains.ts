import { sum } from '@niagara/basics';
import type { House } from '@niagara/house';
import { rectsFt2 } from './plan/size.ts';

/** Btu/h from people, cooking and appliances in each interior area: named shares first, the rest by floor area. */
export function gainsByArea({ areas, gains }: House): Map<string, number> {
  const inside = areas.filter((a) => a.kind === 'interior');
  const size = (area: (typeof inside)[number]) => rectsFt2(area.outline?.rects ?? []);
  const named = sum(Object.values(gains.shares));
  const others = inside.filter((a) => !(a.id in gains.shares));
  const othersFt2 = others.reduce((sum, a) => sum + size(a), 0);
  return new Map(
    inside.map((area) => {
      const share = gains.shares[area.id] ?? ((1 - named) * size(area)) / othersFt2;
      return [area.id, gains.btuh * share];
    }),
  );
}
