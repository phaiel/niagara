import type { Point } from '@niagara/house';
import type { Climate } from '../envelope/calibrate.ts';
import { SOLVE } from '../settings.ts';
import { solveDense } from './dense.ts';
import { type DoorFlow, type DoorState, doorConductance, nextDrop } from './doors.ts';
import type { Buffer, Network } from './network.ts';
import { type HeatSource, heatPattern, nearestCell } from './sources.ts';

// The house with its doors shut is one linear system, factored once. Everything else is a handful of unknowns on top:
// the heat into each held area, the heat through each doorway, and the temperature of each buffer. Superposing their
// fields gives the whole house, so opening a door or moving a thermostat costs one small solve.
// All fields are in °F above outdoors.

/** An area held at a temperature: on average, or at the thermostat's own place when that is known. */
export type Target = { area: string; temperatureF: number; at?: Point | null; source?: HeatSource };

export type SteadyState = {
  climate: Climate;
  /** °F at every cell. */
  field: Float64Array;
  /** Average °F of every area, buffers included. */
  temperatures: Map<string, number>;
  /** Btu/h into each held area. */
  heat: Map<string, number>;
  doors: DoorFlow[];
};

/** A linear reading of a field: one cell, an average, or a sum of heat. */
type Reading = (field: Float64Array) => number;
/** One unknown: the field one unit of it makes, and the equation that fixes it. */
type Unknown = {
  field: Float64Array;
  row: (fields: Float64Array[], self: number) => number[];
  known: () => number;
};

const mean =
  (cells: number[]): Reading =>
  (field) =>
    cells.reduce((sum, k) => sum + (field[k] ?? 0), 0) / cells.length;

function heldArea(network: Network, target: Target, outdoorF: number): Unknown {
  const { grid, solve } = network;
  const spot = target.at && nearestCell(grid, target.area, target.at);
  const cells = typeof spot === 'number' ? [spot] : (grid.cellsOf.get(target.area) ?? []);
  const read = mean(cells);
  return {
    field: solve(heatPattern(network, target.area, target.source ?? {})),
    row: (fields) => fields.map(read),
    known: () => target.temperatureF - outdoorF,
  };
}

function openDoor(network: Network, door: DoorState): Unknown {
  const pattern = new Float64Array(network.grid.cells.length);
  const [from, to] = door.doorway.cells;
  for (const k of from) pattern[k] = (pattern[k] ?? 0) - 1 / from.length;
  for (const k of to) pattern[k] = (pattern[k] ?? 0) + 1 / to.length;
  return {
    field: network.solve(pattern),
    row: (fields, self) => {
      const g = doorConductance(door);
      return fields.map((field, i) => (i === self ? 1 : 0) - g * door.dropOf(field));
    },
    known: () => 0,
  };
}

/** What a buffer takes from the rooms, plus what the ground gives it, leaves for outdoors. */
function buffer(
  network: Network,
  { contacts, outdoorUa, groundUa }: Buffer,
  climate: Climate,
): Unknown {
  const pattern = new Float64Array(network.grid.cells.length);
  for (const { cell, ua } of contacts) pattern[cell] = (pattern[cell] ?? 0) + ua;
  const inward: Reading = (field) =>
    contacts.reduce((sum, c) => sum + c.ua * (field[c.cell] ?? 0), 0);
  const touching = contacts.reduce((sum, c) => sum + c.ua, 0);
  return {
    field: network.solve(pattern),
    row: (fields, self) =>
      fields.map((field, i) => (i === self ? touching + outdoorUa + groundUa : 0) - inward(field)),
    known: () => groundUa * (climate.groundF - climate.outdoorF),
  };
}

/** People, cooking and appliances: heat that comes whatever the weather. */
function gainsField({ house, grid, solve }: Network, gains: Map<string, number>): Float64Array {
  const pattern = new Float64Array(grid.cells.length);
  for (const { id } of house.areas) {
    const cells = grid.cellsOf.get(id) ?? [];
    for (const k of cells) pattern[k] = (gains.get(id) ?? 0) / cells.length;
  }
  return solve(pattern);
}

function superpose(fields: Float64Array[], amounts: number[], base: Float64Array): Float64Array {
  const sum = Float64Array.from(base);
  for (const [i, field] of fields.entries()) {
    const amount = amounts[i] ?? 0;
    for (let k = 0; k < sum.length; k++) sum[k] = (sum[k] ?? 0) + amount * (field[k] ?? 0);
  }
  return sum;
}

type Conditions = {
  targets: Target[];
  climate: Climate;
  gains: Map<string, number>;
  shut: ReadonlySet<string>;
};

/** The temperatures and heat flows the house settles at when these areas are held and everything else is left alone. */
export function steadyState(
  network: Network,
  { targets, climate, gains, shut }: Conditions,
): SteadyState {
  const doors = network.doorways.map((doorway): DoorState => {
    const [from, to] = [mean(doorway.cells[0]), mean(doorway.cells[1])];
    return {
      doorway,
      shut: shut.has(doorway.id),
      dropF: 1,
      dropOf: (field) => from(field) - to(field),
    };
  });
  const unknowns = [
    ...targets.map((target) => heldArea(network, target, climate.outdoorF)),
    ...doors.map((door) => openDoor(network, door)),
    ...network.buffers.map((b) => buffer(network, b, climate)),
  ];
  const fields = unknowns.map((u) => u.field);
  const always = gainsField(network, gains);
  /** Each equation applied to what the gains do on their own. */
  const fromGains = () => unknowns.map((u) => u.row([always], -1)[0] ?? 0);

  let amounts: number[] = [];
  let field = always;
  let moved = Number.POSITIVE_INFINITY;
  for (let step = 0; step < SOLVE.maxSteps && moved > SOLVE.toleranceF; step++) {
    const rows = unknowns.map((u, i) => u.row(fields, i));
    const offsets = fromGains();
    amounts = solveDense(
      rows,
      unknowns.map((u, i) => u.known() - (offsets[i] ?? 0)),
    );
    field = superpose(fields, amounts, always);
    moved = Math.max(0, ...doors.map((door) => nextDrop(door, door.dropOf(field))));
  }
  if (moved > SOLVE.toleranceF) throw new Error('The doorways did not settle');
  return describe(network, { targets, climate, doors, amounts, field });
}

type Solved = {
  targets: Target[];
  climate: Climate;
  doors: DoorState[];
  amounts: number[];
  field: Float64Array;
};

function describe(
  network: Network,
  { targets, climate, doors, amounts, field }: Solved,
): SteadyState {
  const absolute = field.map((f) => f + climate.outdoorF);
  const temperatures = new Map(
    [...network.grid.cellsOf].map(([id, cells]) => [id, mean(cells)(absolute)]),
  );
  const offset = targets.length + doors.length;
  for (const [i, { id }] of network.buffers.entries())
    temperatures.set(id, (amounts[offset + i] ?? 0) + climate.outdoorF);
  const heat = new Map<string, number>();
  for (const [i, { area }] of targets.entries())
    heat.set(area, (heat.get(area) ?? 0) + (amounts[i] ?? 0));
  return {
    climate,
    field: absolute,
    temperatures,
    heat,
    doors: doors.map(({ doorway }, i) => ({
      id: doorway.id,
      between: doorway.between,
      btuh: amounts[targets.length + i] ?? 0,
    })),
  };
}
