import { type House, houses } from '@niagara/house';
import { beforeAll, describe, expect, test } from 'vitest';
import { calibrationFactor } from '../envelope/calibrate.ts';
import { coldestDay, heatModel, usuallyShut } from '../model.ts';
import { type Inputs, type State, startOf } from './state.ts';
import { runTo, SYSTEMS, step } from './step.ts';
import { type World, worldOf } from './world.ts';

const HOUR = 60;
const DAY = 24 * HOUR;

const theHouse = (answers = {}): House => {
  const house = houses(answers).find((h) => h.id === 'today');
  if (!house) throw new Error('No house today');
  return house;
};
const CALIBRATION = calibrationFactor(theHouse());
const modelOf = (house: House) => heatModel(house, CALIBRATION);
const steadyInputs = (house: House, outdoorF: number, setpointF = 68): Inputs => ({
  outdoorF: () => outdoorF,
  setpointF: () => setpointF,
  shut: usuallyShut(house),
  valveOpen: () => null,
});

/** A house that has been running for `days` in unchanging weather. */
function running(house: House, outdoorF: number, { days = 2, stepMin = 1 } = {}) {
  const model = modelOf(house);
  const steady = coldestDay(model, { outdoorF, groundF: house.site.groundF });
  const world = worldOf(model, stepMin);
  const inputs = steadyInputs(house, outdoorF);
  const start = startOf(world, inputs, steady.temperatures);
  return { steady, world, inputs, state: runTo(world, start, inputs, { minute: days * DAY }) };
}

/** Btu above 0 °F in the air, the walls, the emitters and the water. */
function stored(world: World, state: State): number {
  const sum = (temperatures: number[], capacity: (i: number) => number) =>
    temperatures.reduce((total, f, i) => total + f * capacity(i), 0);
  return (
    sum(state.rooms, (i) => world.capacities[i] ?? 0) +
    sum(state.emitters, (i) => world.emitters[i]?.capacity ?? 0) +
    state.slabs.reduce(
      (total, layers, i) => total + sum(layers, (k) => world.fabric.slabs[i]?.capacities[k] ?? 0),
      0,
    ) +
    state.waterF * world.waterCapacity
  );
}

/** Each area's average temperature and heat, and every burn, over a stretch of running. */
function watch(world: World, from: State, inputs: Inputs, minutes: number) {
  const rooms = from.rooms.map(() => 0);
  const burns: number[] = [];
  let lit = 0;
  let steps = 0;
  const end = runTo(world, from, inputs, {
    minute: from.minute + minutes,
    see: ({ rooms: now, burner }) => {
      steps += 1;
      for (const [i, f] of now.entries()) rooms[i] = (rooms[i] ?? 0) + f;
      if (burner.on) lit += world.stepMin;
      else if (lit) {
        burns.push(lit);
        lit = 0;
      }
    },
  });
  const btuh = (end.meters.burnerBtu - from.meters.burnerBtu) / (minutes / HOUR);
  return { rooms: rooms.map((total) => total / steps), burns, btuh, end };
}

describe.each([10, 38])('in steady weather at %d °F', (outdoorF) => {
  let run: ReturnType<typeof running>;
  let seen: ReturnType<typeof watch>;
  beforeAll(() => {
    run = running(theHouse(), outdoorF, { days: 3 });
    seen = watch(run.world, run.state, run.inputs, 3 * DAY);
  });

  test('the boiler gives what the steady model says the house needs, within 3%', () => {
    const needed = [...run.steady.heat.values()].reduce((sum, btuh) => sum + btuh, 0);
    expect(Math.abs(seen.btuh / needed - 1)).toBeLessThan(0.03);
  });

  test('every area without a thermostat drifts to within a degree of the steady model', () => {
    const drifting = run.world.house.areas.flatMap((a, i) =>
      a.emitters.length ? [] : [[seen.rooms[i], run.steady.temperatures.get(a.id)] as const],
    );
    for (const [timed = 0, steady = 0] of drifting)
      expect(Math.abs(timed - steady)).toBeLessThan(1);
  });
});

test('no heat is made or lost: what comes in is stored or leaves', () => {
  const { world, state, inputs } = running(theHouse(), 20, { days: 1 });
  const colder = { ...inputs, outdoorF: (minute: number) => 20 - (minute % DAY) / HOUR };
  const later = runTo(world, state, colder, { minute: state.minute + DAY });
  const over = (meter: 'burnerBtu' | 'gainsBtu' | 'lostBtu') =>
    later.meters[meter] - state.meters[meter];
  const change = stored(world, later) - stored(world, state);
  expect(change / (over('burnerBtu') + over('gainsBtu') - over('lostBtu'))).toBeCloseTo(1, 6);
});

describe('the rules of the loop', () => {
  let run: ReturnType<typeof running>;
  beforeAll(() => {
    run = running(theHouse(), 38, { days: 1 });
  });

  test('the state is all there is: saved and loaded every minute, the day comes out the same', () => {
    const { world, inputs, state } = run;
    let reloaded = state;
    for (let i = 0; i < DAY; i++)
      reloaded = step(world, JSON.parse(JSON.stringify(reloaded)) as State, inputs);
    expect(reloaded).toEqual(runTo(world, state, inputs, { minute: state.minute + DAY }));
  });

  test.each(SYSTEMS.map((system) => [system.name, system] as const))(
    '%s never changes the state it was given',
    (_, system) => {
      const { world, inputs, state } = run;
      const before = structuredClone(state);
      system(world, state, inputs);
      expect(state).toEqual(before);
    },
  );

  test('it makes no difference which area is listed first', () => {
    const house = theHouse();
    const turned = {
      ...house,
      areas: house.areas.toReversed().map((a) => ({ ...a, emitters: a.emitters.toReversed() })),
      doors: house.doors.toReversed(),
    };
    const after = (h: House) => {
      const { world, state } = running(h, 38, { days: 0.5 });
      return new Map(world.house.areas.map((a, i) => [a.id, state.rooms[i] ?? 0]));
    };
    const [one, other] = [after(house), after(turned)];
    for (const [id, f] of one) expect(other.get(id)).toBeCloseTo(f, 6);
  });

  test('steps of 15 seconds find the same day', () => {
    const coarse = running(theHouse(), 38, { days: 2 });
    const fine = running(theHouse(), 38, { days: 2, stepMin: 0.25 });
    const [a, b] = [coarse, fine].map((r) => watch(r.world, r.state, r.inputs, 2 * DAY));
    expect(Math.abs((a?.btuh ?? 0) / (b?.btuh ?? 1) - 1)).toBeLessThan(0.02);
    for (const [i, f] of (a?.rooms ?? []).entries())
      expect(Math.abs(f - (b?.rooms[i] ?? 0))).toBeLessThan(0.2);
  });

  test('a recorded day drives it: the same valves give the same rooms, whatever the thermostats say', () => {
    const { world, inputs, state } = run;
    const recorded: boolean[][] = [];
    const end = { minute: state.minute + DAY };
    const lived = runTo(world, state, inputs, {
      ...end,
      see: ({ controls }) => recorded.push(controls.map((c) => c.open)),
    });
    const replay: Inputs = {
      ...inputs,
      setpointF: () => 0,
      valveOpen: (area, minute) =>
        recorded[minute - state.minute]?.[world.controls.findIndex((c) => c.area === area)] ?? null,
    };
    const replayed = runTo(world, state, replay, end);
    expect(replayed.rooms).toEqual(lived.rooms);
    expect(replayed.meters).toEqual(lived.meters);
  });

  test('no thermostat turns round in under ten minutes', () => {
    const { world, inputs, state } = run;
    const since = state.controls.map(() => Number.POSITIVE_INFINITY);
    let before = state;
    runTo(world, state, inputs, {
      minute: state.minute + 2 * DAY,
      see: (now) => {
        for (const [i, { calling }] of now.controls.entries()) {
          const turned = calling !== before.controls[i]?.calling;
          if (turned) expect(since[i]).toBeGreaterThan(10);
          since[i] = turned ? 0 : (since[i] ?? 0) + 1;
        }
        before = now;
      },
    });
  });
});

describe('what only time shows', () => {
  test('a night setback saves gas, and the rooms are back by the afternoon', () => {
    const { world, state, inputs } = running(theHouse(), 30, { days: 2 });
    const night = (minute: number) => minute % DAY < 6 * HOUR;
    const setBack = { ...inputs, setpointF: (_: string, m: number) => (night(m) ? 62 : 68) };
    const held = watch(world, state, inputs, DAY);
    const eased = watch(world, state, setBack, DAY);
    expect(eased.btuh).toBeLessThan(held.btuh);
    const living = world.places.indexOf('living');
    const noon = runTo(world, state, setBack, { minute: state.minute + 14 * HOUR });
    expect(noon.rooms[living]).toBeGreaterThan(67);
  });

  test('the boiler cycles when the house takes less than its lowest fire, and not in deep cold', () => {
    const burns = (outdoorF: number) => {
      const { world, state, inputs } = running(theHouse(), outdoorF, { days: 1 });
      return watch(world, state, inputs, DAY).burns.length;
    };
    expect(burns(45)).toBeGreaterThan(5);
    expect(burns(0)).toBe(0);
  });

  test('heavier radiators slow the house down and leave what it needs alone', () => {
    const [light, heavy] = [theHouse(), theHouse({ radiator_water: 'more' })].map(modelOf);
    if (!(light && heavy)) throw new Error('No models');
    expect(coldestDay(heavy).heat).toEqual(coldestDay(light).heat);
    const held = (model: typeof light) =>
      worldOf(model).emitters.reduce((sum, e) => sum + e.capacity, 0);
    expect(held(heavy)).toBeGreaterThan(held(light));
  });
});
