import { MINUTES_PER_HOUR } from '../constants.ts';
import { doorConductance } from '../solve/doors.ts';
import { add, type Balance, copyOf, emptyBalance, give, join, solve } from './balance.ts';
import { type System, supplyTargetF } from './controls.ts';
import { WATER_LB_PER_GAL } from './settings.ts';
import { onTheirOwn, type ReadySlab } from './slab.ts';
import type { Inputs, State } from './state.ts';
import type { World } from './world.ts';

// One minute of heat, by backward Euler: every flow is worked out at the temperatures the minute ends with. That stays
// stable however fast one part answers and however slow another, so a radiator valve and a brick wall share one step.
//
// The unknowns are the areas and the boiler water. Walls and emitters are worked out of the balance first and put back
// after, since each touches only two of those.

/** The parts of the balance that are the same every minute. */
const fixedParts = new WeakMap<World, Balance>();

/** What a slab does to the places at its ends, its layers worked out. */
function joinSlab(balance: Balance, { from, to, links, near, far }: ReadySlab) {
  const [inner = 0, outer = 0] = [links[0], links.at(-1)];
  add(balance, from, from, inner * (1 - (near[0] ?? 0)));
  add(balance, from, to, -inner * (far[0] ?? 0));
  add(balance, to, to, outer * (1 - (far.at(-1) ?? 0)));
  add(balance, to, from, -outer * (near.at(-1) ?? 0));
}

function fixedPart(world: World): Balance {
  const done = fixedParts.get(world);
  if (done) return done;
  const { water, places, capacities, waterCapacity, gains, fabric, stepH } = world;
  const balance = emptyBalance(water + 1, places.length - water - 1);
  for (const [room, capacity] of capacities.entries()) {
    add(balance, room, room, capacity / stepH);
    give(balance, room, gains[room] ?? 0);
  }
  add(balance, water, water, waterCapacity / stepH);
  for (const slab of fabric.slabs) joinSlab(balance, slab);
  for (const { from, to, ua } of fabric.links) join(balance, from, to, ua);
  fixedParts.set(world, balance);
  return balance;
}

/** An emitter between the water and its room, both conductances as they stand this minute. */
type Running = {
  flowUa: number;
  room: number;
  circuit: number;
  waterUa: number;
  roomUa: number;
  stored: number;
  f: number;
};

function running(world: World, state: State): Running[] {
  return world.emitters.map((emitter, i) => {
    const f = state.emitters[i] ?? 0;
    const roomF = state.rooms[emitter.room] ?? 0;
    const circuit = world.circuits[emitter.circuit];
    const overRoom = f - roomF;
    const roomUa = overRoom > 0 ? emitter.output(f, roomF) / overRoom : 0;
    const stored = emitter.capacity / world.stepH;
    const open = state.controls[emitter.control]?.open === true;
    if (!open || !circuit) return { ...emitter, waterUa: 0, flowUa: 0, roomUa, stored, f };
    // A mixing valve lets in only as much boiler water as brings the supply to its target.
    const targetF = supplyTargetF(world, circuit, state.outdoorF);
    const wide = !circuit.mixing || state.waterF <= targetF;
    const opening = wide ? 1 : Math.max(0, (targetF - f) / (state.waterF - f));
    return { ...emitter, waterUa: emitter.flowUa * opening, roomUa, stored, f };
  });
}

function joinDoors(balance: Balance, { doorways }: World, { rooms }: State, shut: Inputs['shut']) {
  for (const doorway of doorways) {
    const { from, to, id } = doorway;
    const dropF = (rooms[from] ?? 0) - (rooms[to] ?? 0);
    join(balance, from, to, doorConductance({ doorway, shut: shut.has(id), dropF }));
  }
}

/** The minute's balance: the fixed part, the heat everything starts with, and the emitters as they are running. */
function balanceOf(world: World, state: State, emitters: Running[], own: number[][]): Balance {
  const balance = copyOf(fixedPart(world));
  const { water, capacities, waterCapacity, fabric, stepH } = world;
  for (const [room, f] of state.rooms.entries())
    give(balance, room, ((capacities[room] ?? 0) / stepH) * f);
  give(balance, water, (waterCapacity / stepH) * state.waterF + state.burner.btuh);
  for (const [i, { from, to, links }] of fabric.slabs.entries()) {
    give(balance, from, (links[0] ?? 0) * (own[i]?.[0] ?? 0));
    give(balance, to, (links.at(-1) ?? 0) * (own[i]?.at(-1) ?? 0));
  }
  for (const { room, waterUa, roomUa, stored, f } of emitters) {
    const all = waterUa + roomUa + stored;
    join(balance, water, room, (waterUa * roomUa) / all);
    add(balance, water, water, (waterUa * stored) / all);
    add(balance, room, room, (roomUa * stored) / all);
    give(balance, water, ((waterUa * stored) / all) * f);
    give(balance, room, ((roomUa * stored) / all) * f);
  }
  return balance;
}

/** What a circuit's meter shows. A circuit that is not flowing keeps the water it last had. */
function circuitsAfter(world: World, state: State, emitters: Running[], heatFrom: number[]) {
  return world.circuits.map((circuit, i) => {
    const flowing = emitters.flatMap((e, k) =>
      e.circuit === i && e.flowUa > 0 ? [{ ...e, k }] : [],
    );
    const flowUa = flowing.reduce((sum, e) => sum + e.flowUa, 0);
    if (!flowUa) return { supplyF: state.circuits[i]?.supplyF ?? state.waterF, btuh: 0, gpm: 0 };
    const targetF = supplyTargetF(world, circuit, state.outdoorF);
    return {
      supplyF: circuit.mixing ? Math.min(state.waterF, targetF) : state.waterF,
      btuh: flowing.reduce((sum, e) => sum + (heatFrom[e.k] ?? 0), 0),
      gpm: flowUa / (2 * WATER_LB_PER_GAL * MINUTES_PER_HOUR),
    };
  });
}

export const heat: System = (world, state, { shut }) => {
  const own = world.fabric.slabs.map((slab, i) => onTheirOwn(slab, state.slabs[i] ?? []));
  const emitters = running(world, state);
  const balance = balanceOf(world, state, emitters, own);
  joinDoors(balance, world, state, shut);
  const known = [state.outdoorF, world.house.site.groundF];
  const at = [...solve(balance, known), ...known];
  const rooms = at.slice(0, world.water);
  const waterF = at[world.water] ?? state.waterF;

  const slabs = world.fabric.slabs.map(({ from, to, near, far }, i) =>
    (own[i] ?? []).map(
      (f, layer) => f + (near[layer] ?? 0) * (at[from] ?? 0) + (far[layer] ?? 0) * (at[to] ?? 0),
    ),
  );
  const after = emitters.map(
    ({ waterUa, roomUa, stored, room, f }) =>
      (stored * f + waterUa * waterF + roomUa * (rooms[room] ?? 0)) / (stored + waterUa + roomUa),
  );
  const heatFrom = emitters.map((e, i) => e.waterUa * (waterF - (after[i] ?? 0)));
  const gains = world.gains.reduce((sum, btuh) => sum + btuh, 0);
  return {
    rooms,
    waterF,
    slabs,
    emitters: after,
    circuits: circuitsAfter(world, { ...state, waterF }, emitters, heatFrom),
    meters: {
      ...state.meters,
      gainsBtu: state.meters.gainsBtu + gains * world.stepH,
      lostBtu: state.meters.lostBtu + leaving(world, at, slabs) * world.stepH,
    },
  };
};

/** Btu/h going out to the weather and into the ground. */
function leaving({ fabric, water }: World, at: number[], slabs: number[][]): number {
  const slabLoss = fabric.slabs.reduce((sum, { to, links }, i) => {
    if (to < water) return sum;
    return sum + (links.at(-1) ?? 0) * ((slabs[i]?.at(-1) ?? 0) - (at[to] ?? 0));
  }, 0);
  return fabric.links.reduce(
    (sum, { from, to, ua }) => (to < water ? sum : sum + ua * ((at[from] ?? 0) - (at[to] ?? 0))),
    slabLoss,
  );
}
