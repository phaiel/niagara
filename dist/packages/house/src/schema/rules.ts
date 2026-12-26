// What must hold across the whole house, beyond the shape of each part.
import { type Area, OUTDOORS } from './area.ts';
import type { Plant } from './plant.ts';
import type { Rect } from './primitives.ts';

type Checked = {
  areas: Area[];
  constructions: Record<string, unknown>;
  floors: { level: number; name: string; inside: Rect[] }[];
  doors: { between: [string, string] }[];
  gains: { shares: Record<string, number> };
  plant: Plant;
};

const TOUCHING_FT2 = 0.01;
const COVERED_FT2 = 0.1;

const duplicates = (ids: string[]) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

function* overlaps(areas: Area[]) {
  const placed = areas.flatMap((area) =>
    (area.outline?.rects ?? []).map((rect) => ({ area, rect, level: area.outline?.level })),
  );
  for (const [i, a] of placed.entries())
    for (const b of placed.slice(i + 1))
      if (a.level === b.level && overlap(a.rect, b.rect) > TOUCHING_FT2)
        yield `${a.area.id} and ${b.area.id} cover the same floor`;
}

const ft2 = ([x0, d0, x1, d1]: Rect) => (x1 - x0) * (d1 - d0);
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

/** With no overlaps, the areas cover a floor exactly when both sums match its size. */
function* uncovered({ areas, floors }: Checked) {
  for (const { level, name, inside } of floors) {
    const rects = areas.flatMap((a) => (a.outline?.level === level ? a.outline.rects : []));
    const size = total(inside.map(ft2));
    const within = total(rects.flatMap((r) => inside.map((part) => overlap(r, part))));
    const gap = size - within;
    const outside = total(rects.map(ft2)) - within;
    if (gap > COVERED_FT2) yield `${name}: ${gap.toFixed(1)} ft² belongs to no area`;
    if (outside > COVERED_FT2) yield `${name}: areas reach ${outside.toFixed(1)} ft² outside it`;
  }
}

function* unknownAreas({ areas, doors, gains }: Checked) {
  const known = new Set([OUTDOORS, ...areas.map((a) => a.id)]);
  const named = [
    ...areas.flatMap((a) => [...a.walls, ...a.surfaces].map((s) => s.beyond)),
    ...doors.flatMap((d) => d.between),
    ...Object.keys(gains.shares),
  ];
  for (const id of new Set(named)) if (!known.has(id)) yield `Unknown area ${id}`;
}

function* unknownConstructions({ areas, constructions }: Checked) {
  const used = areas.flatMap((a) => [
    ...[...a.surfaces, ...a.walls].map((s) => s.construction),
    ...a.walls.flatMap((w) => w.openings.map((o) => o.construction)),
  ]);
  for (const id of new Set(used)) if (!constructions[id]) yield `Unknown construction ${id}`;
}

function* brokenControls({ areas, plant }: Checked) {
  const valves = areas.flatMap((a) => a.thermostat?.valves ?? []);
  const circuits = new Set(plant.circuits.map((c) => c.id));
  for (const valve of valves)
    if (!circuits.has(valve.circuit)) yield `${valve.id} is on unknown circuit ${valve.circuit}`;
  const known = new Set(valves.map((v) => v.id));
  for (const emitter of areas.flatMap((a) => a.emitters))
    if (emitter.valve && !known.has(emitter.valve))
      yield `${emitter.id} is on unknown valve ${emitter.valve}`;
}

function* repeated({ areas }: Checked) {
  const lists = {
    area: areas.map((a) => a.id),
    valve: areas.flatMap((a) => a.thermostat?.valves.map((v) => v.id) ?? []),
    emitter: areas.flatMap((a) => a.emitters.map((e) => e.id)),
  };
  for (const [kind, ids] of Object.entries(lists))
    for (const id of duplicates(ids)) yield `Two ${kind}s are called ${id}`;
}

function* unsized({ areas }: Checked) {
  for (const area of areas)
    if (!area.outline && area.volumeFt3 === undefined)
      yield `${area.id} needs an outline or a volume`;
  for (const area of areas)
    if (area.ground && area.outline)
      yield `${area.id}: only an area off the plan can touch the ground`;
}

export const problemsIn = (house: Checked): string[] => [
  ...repeated(house),
  ...unknownAreas(house),
  ...unknownConstructions(house),
  ...brokenControls(house),
  ...unsized(house),
  ...overlaps(house.areas),
  ...uncovered(house),
];
