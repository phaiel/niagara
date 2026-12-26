import type { House } from '@niagara/house';
import { warmFloorSurfaceF } from '../emitters/warmFloor.ts';
import { alongWall, designWaterF } from '../model.ts';
import type { SteadyState } from '../solve/steady.ts';
import type { WarmSurfaces } from './faces.ts';

/** What is warm in the areas that are heating: each floor only as warm as the heat its area is getting makes it. */
export function warmSurfaces(
  house: House,
  { heat, temperatures }: SteadyState,
  heating: ReadonlySet<string>,
): WarmSurfaces {
  const surfaces: WarmSurfaces = { radiators: [], floors: [] };
  for (const { id, emitters } of house.areas.filter((a) => heating.has(a.id)))
    for (const emitter of emitters) {
      const roomF = temperatures.get(id) ?? house.site.indoorF;
      if (emitter.kind === 'radiator')
        surfaces.radiators.push({
          area: id,
          side: emitter.wall,
          span: alongWall(emitter),
          heightFt: emitter.size.height,
          f: designWaterF(house, emitter),
        });
      else
        surfaces.floors.push({
          area: id,
          panels: emitter.panels,
          f: warmFloorSurfaceF(emitter, heat.get(id) ?? 0, roomF),
        });
    }
  return surfaces;
}
