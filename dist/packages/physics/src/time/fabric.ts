import { type House, OUTDOORS } from '@niagara/house';
import { GROUND, type HeatPath } from '../envelope/heatPaths.ts';
import { layerR } from '../envelope/resistance.ts';
import type { HeatModel } from '../model.ts';
import { FLOOR_U, MIXING, PARTITION_U } from '../settings.ts';
import type { Network } from '../solve/network.ts';
import { doorId } from '../solve/network.ts';
import { HOUSE_TRAITS, traitValue } from '../traits.ts';
import { OUTSIDE_FILM_R, SLAB_FILM_R } from './settings.ts';
import { type Ends, type ReadySlab, readySlab, type Slab, type Stack, slabOf } from './slab.ts';

/** Heat between two places with nothing in between to hold it: glass, leaking air, an opening without a door. */
export type Link = Ends & { ua: number };

/** Everything between the places of a house. Places are its areas in order, the boiler water, outdoors, then the ground. */
export type Fabric = { slabs: FabricSlab[]; links: Link[] };
/** `path` is the way out it stands in; null for what is inside the house. */
export type FabricSlab = ReadySlab & { path: HeatPath | null };

/** The boiler's water, mixed: the one place that is solved for and is not an area. */
export const WATER = 'water';

export const placesOf = ({ areas }: House): string[] => [
  ...areas.map((a) => a.id),
  WATER,
  OUTDOORS,
  GROUND,
];

type Solid = Pick<HeatPath, 'beyond' | 'ua'> & { through: NonNullable<HeatPath['through']> };

/** A construction as heat meets it, from the room outward. */
function solidStack(house: House, { beyond, ua, through }: Solid): Stack {
  const { ft2 } = through;
  const construction = house.constructions[through.construction];
  if (!construction) throw new Error(`Unknown construction ${through.construction}`);
  if ('u' in construction) {
    const { name, u, capacity } = construction;
    return { layers: [{ name, r: 1 / u, capacity }], innerFilmR: 0, outerFilmR: 0, ft2, ua };
  }
  const { filmsR, layers } = construction;
  const outerFilmR = beyond === OUTDOORS ? OUTSIDE_FILM_R : filmsR / 2;
  return { layers: layers.toReversed(), innerFilmR: filmsR - outerFilmR, outerFilmR, ft2, ua };
}

/** The basement's slab and buried walls, then soil. The soil itself takes months to change, so here it only resists. */
function throughGround(house: House, { area, ua }: HeatPath): Stack {
  const contact = house.areas.find((a) => a.id === area)?.ground;
  if (!contact) throw new Error(`${area} does not touch the ground`);
  const { floor, wall, floorFt2, perimeterFt, depthFt } = contact;
  const ft2 = floorFt2 + perimeterFt * depthFt;
  const held = (layers: typeof floor) => layers.reduce((sum, layer) => sum + layer.capacity, 0);
  const capacity = (held(floor) * floorFt2 + held(wall) * (ft2 - floorFt2)) / ft2;
  const r = floor.reduce((sum, layer) => sum + layerR(layer), 0);
  return {
    layers: [{ name: 'Slab and buried walls', r, capacity }],
    innerFilmR: SLAB_FILM_R,
    outerFilmR: ft2 / ua - SLAB_FILM_R - r,
    ft2,
    ua,
  };
}

function insideFabric({ grid, links }: Network, walledOff: ReadonlySet<string>) {
  const totals = new Map<
    string,
    { a: string; b: string; kind: 'wall' | 'floor' | 'open'; ua: number }
  >();
  for (const [i, j, ua] of links) {
    const [a, b] = [grid.cells[i], grid.cells[j]];
    if (!(a && b) || a.area === b.area || walledOff.has(doorId([a.area, b.area]))) continue;
    const across = ua === MIXING ? 'open' : 'wall';
    const kind = a.level === b.level ? across : 'floor';
    const key = `${kind} ${doorId([a.area, b.area])}`;
    const sum = totals.get(key) ?? { a: a.area, b: b.area, kind, ua: 0 };
    totals.set(key, { ...sum, ua: sum.ua + ua });
  }
  return [...totals.values()];
}

type Part = Slab & { path: HeatPath | null };
const holdsHeat = ({ capacities }: Slab) => capacities.some((c) => c > 0);

/** The envelope: a slab for each wall, ceiling, floor, door and window, and a link for the air that leaks. */
function envelope({ house, paths }: HeatModel, ends: (a: string, b: string) => Ends) {
  const slabs: Part[] = [];
  const links: Link[] = [];
  for (const path of paths) {
    const between = ends(path.area, path.beyond);
    if (path.part === 'ground')
      slabs.push({ ...slabOf(between, throughGround(house, path)), path });
    else if (path.through)
      slabs.push({
        ...slabOf(between, solidStack(house, { ...path, through: path.through })),
        path,
      });
    else links.push({ ...between, ua: path.ua });
  }
  return { slabs, links };
}

/** Partitions and floors inside the house. */
function inside({ house, paths, network }: HeatModel, ends: (a: string, b: string) => Ends) {
  const walledOff = new Set(
    paths.flatMap((p) => [doorId([p.area, p.beyond]), doorId([p.beyond, p.area])]),
  );
  const slabs: Part[] = [];
  const links: Link[] = [];
  for (const { a, b, kind, ua } of insideFabric(network, walledOff)) {
    if (kind === 'open') links.push({ ...ends(a, b), ua });
    else {
      const ft2 = ua / (kind === 'wall' ? PARTITION_U : FLOOR_U);
      const through = { construction: house.inside[kind], ft2 };
      const slab = slabOf(ends(a, b), solidStack(house, { beyond: b, ua, through }));
      slabs.push({ ...slab, path: null });
    }
  }
  return { slabs, links };
}

const asLink = ({ from, to, links }: Slab): Link => ({
  from,
  to,
  ua: 1 / links.reduce((sum, g) => sum + 1 / g, 0),
});

export function fabricOf(model: HeatModel, stepH: number): Fabric {
  const held = traitValue(model.traits, HOUSE_TRAITS.heatHeld);
  const places = placesOf(model.house);
  const ends = (a: string, b: string) => ({ from: places.indexOf(a), to: places.indexOf(b) });
  const parts = [envelope(model, ends), inside(model, ends)];
  const slabs = parts.flatMap((part) => part.slabs);
  return {
    slabs: slabs.filter(holdsHeat).map((slab) => {
      const capacities = slab.capacities.map((c) => c * held);
      return { ...readySlab({ ...slab, capacities }, stepH), path: slab.path };
    }),
    links: [
      ...parts.flatMap((part) => part.links),
      ...slabs.filter((slab) => !holdsHeat(slab)).map(asLink),
    ],
  };
}
