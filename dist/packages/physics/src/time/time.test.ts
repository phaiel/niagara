import { MINUTES_PER_DAY, MINUTES_PER_HOUR, sum } from '@niagara/basics';
import { builtHouse, type House } from '@niagara/house';
import { beforeAll, describe, expect, test } from 'vitest';
import { calibrationFactor } from '../envelope/calibrate.ts';
import { coldestDay, heatModel, usuallyShut } from '../model.ts';
import { DARK, sunlightAt } from '../sun/sunlight.ts';
import { type Inputs, type State, startOf } from './state.ts';
import { runTo, SYSTEMS, step } from './step.ts';
import { type World, worldOf } from './world.ts';

const CALIBRATION = calibrationFactor(builtHouse());
const modelOf = (house: House) => heatModel(house, CALIBRATION);
const steadyInputs = (house: House, outdoorF: number, setpointF = 68): Inputs => ({
  outdoorF: () => outdoorF,
  setpointF: () => setpointF,
  shut: usuallyShut(house),
  valveOpen: () => null,
  supplyF: () => null,
  roomF: () => null,
  sunlight: () => DARK,
});

/** A house that has been running for `days` in unchanging weather. */
function running(house: House, outdoorF: number, { days = 2, stepMin = 1 } = {}) {
  const model = modelOf(house);
  const steady = coldestDay(model, { outdoorF, groundF: house.site.groundF });
  const world = worldOf(model, stepMin);
  const inputs = steadyInputs(house, outdoorF);
  const start = startOf(world, inputs, steady.temperatures);
  return {
    steady,
    world,
    inputs,
    state: runTo(world, start, inputs, { minute: days * MINUTES_PER_DAY }),
  };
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
  const btuh = (end.meters.burnerBtu - from.meters.burnerBtu) / (minutes / MINUTES_PER_HOUR);
  return { rooms: rooms.map((total) => total / steps), burns, btuh, end };
}

describe.each([10, 38])('in steady weather at %d °F', (outdoorF) => {
  let run: ReturnType<typeof running>;
  let seen: ReturnType<typeof watch>;
  beforeAll(() => {
    run = running(builtHouse(), outdoorF, { days: 3 });
    seen = watch(run.world, run.state, run.inputs, 3 * MINUTES_PER_DAY);
  });

  test('the boiler gives what the steady model says the house needs, within 3%', () => {
    const needed = sum(run.steady.heat.values());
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

/** Minute 0 is midnight in Lakewood on a clear January day. */
const MIDNIGHT = Date.UTC(2026, 0, 15, 5);
const clearSky =
  ({ site }: House) =>
  (minute: number) =>
    sunlightAt(site, MIDNIGHT + minute * 60_000, { directWm2: 700, diffuseWm2: 60 });
/** Water that swings the way a cycling boiler's does. */
const swinging = (_: string, minute: number) => 120 + 15 * Math.sin(minute / 20);

test.each([
  ['on its own', {}],
  ['with its water recorded', { supplyF: swinging }],
  ['with a room held', { roomF: (area: string) => (area === 'living' ? 71 : null) }],
])('no heat is made or lost %s: what comes in is stored or leaves', (_, recorded) => {
  const { world, state, inputs } = running(builtHouse(), 20, { days: 1 });
  const colder = {
    ...inputs,
    ...recorded,
    sunlight: clearSky(world.house),
    outdoorF: (minute: number) => 20 - (minute % MINUTES_PER_DAY) / MINUTES_PER_HOUR,
  };
  const later = runTo(world, state, colder, { minute: state.minute + MINUTES_PER_DAY });
  const over = (meter: 'burnerBtu' | 'gainsBtu' | 'lostBtu') =>
    later.meters[meter] - state.meters[meter];
  const change = stored(world, later) - stored(world, state);
  expect(change / (over('burnerBtu') + over('gainsBtu') - over('lostBtu'))).toBeCloseTo(1, 6);
});

describe('the rules of the loop', () => {
  let run: ReturnType<typeof running>;
  beforeAll(() => {
    run = running(builtHouse(), 38, { days: 1 });
  });

  test('the state is all there is: saved and loaded every minute, the day comes out the same', () => {
    const { world, inputs, state } = run;
    let reloaded = state;
    for (let i = 0; i < MINUTES_PER_DAY; i++)
      reloaded = step(world, JSON.parse(JSON.stringify(reloaded)) as State, inputs);
    expect(reloaded).toEqual(
      runTo(world, state, inputs, { minute: state.minute + MINUTES_PER_DAY }),
    );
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
    const house = builtHouse();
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
    const coarse = running(builtHouse(), 38, { days: 2 });
    const fine = running(builtHouse(), 38, { days: 2, stepMin: 0.25 });
    const [a, b] = [coarse, fine].map((r) =>
      watch(r.world, r.state, r.inputs, 2 * MINUTES_PER_DAY),
    );
    expect(Math.abs((a?.btuh ?? 0) / (b?.btuh ?? 1) - 1)).toBeLessThan(0.02);
    for (const [i, f] of (a?.rooms ?? []).entries())
      expect(Math.abs(f - (b?.rooms[i] ?? 0))).toBeLessThan(0.2);
  });

  test('a recorded day drives it: the same valves give the same rooms, whatever the thermostats say', () => {
    const { world, inputs, state } = run;
    const recorded: boolean[][] = [];
    const end = { minute: state.minute + MINUTES_PER_DAY };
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
      minute: state.minute + 2 * MINUTES_PER_DAY,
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

describe('the sun', () => {
  const day = (sun: boolean) => {
    const { world, state, inputs } = running(builtHouse(), 30, { days: 1 });
    const lit = sun ? { ...inputs, sunlight: clearSky(world.house) } : inputs;
    return { world, seen: watch(world, state, lit, MINUTES_PER_DAY) };
  };
  const [clear, dull] = [day(true), day(false)];
  const warmerBy = (area: string) => {
    const i = clear.world.places.indexOf(area);
    return (clear.seen.rooms[i] ?? 0) - (dull.seen.rooms[i] ?? 0);
  };

  test('saves gas on a clear day', () => {
    expect(clear.seen.btuh).toBeLessThan(0.97 * dull.seen.btuh);
  });

  test('warms the sunroom most, and hardly reaches a closet without a window', () => {
    expect(warmerBy('sunroom')).toBeGreaterThan(2);
    expect(warmerBy('sunroom')).toBeGreaterThan(warmerBy('coat_closet') + 1);
  });

  test('warms a sunny wall through, later than it shines', () => {
    const { world, seen } = clear;
    const south = world.fabric.slabs.findIndex((s) => s.path?.surface === 'left_bedroom.left');
    expect(world.sunfall.claddings[south]).not.toBeNull();
    expect(seen.end.sun.outerF[south]).toBe(0);
    expect(seen.end.slabs[south]?.[0]).toBeGreaterThan(dull.seen.end.slabs[south]?.[0] ?? 0);
  });
});

describe('recorded water', () => {
  test('goes to the emitters as recorded, and the boiler is what must have made it', () => {
    const { world, state, inputs } = running(builtHouse(), 20, { days: 1 });
    const supplyF = (circuit: string) => (circuit === 'cast_iron' ? 130 : 95);
    const { btuh, end } = watch(world, state, { ...inputs, supplyF }, MINUTES_PER_DAY);
    expect(end.waterF).toBeCloseTo(130, 1);
    const flowing = end.circuits.filter((c) => c.btuh > 0).map((c) => c.supplyF);
    for (const f of flowing)
      expect([130, 95].some((given) => Math.abs(f - given) < 0.1)).toBe(true);
    const usual = watch(world, state, inputs, MINUTES_PER_DAY).btuh;
    expect(Math.abs(btuh / usual - 1)).toBeLessThan(0.05);
  });
});

describe('what only time shows', () => {
  test('a night setback saves gas, and the rooms are back by the afternoon', () => {
    const { world, state, inputs } = running(builtHouse(), 30, { days: 2 });
    const night = (minute: number) => minute % MINUTES_PER_DAY < 6 * MINUTES_PER_HOUR;
    const setBack = { ...inputs, setpointF: (_: string, m: number) => (night(m) ? 62 : 68) };
    const held = watch(world, state, inputs, MINUTES_PER_DAY);
    const eased = watch(world, state, setBack, MINUTES_PER_DAY);
    expect(eased.btuh).toBeLessThan(held.btuh);
    const living = world.places.indexOf('living');
    const noon = runTo(world, state, setBack, { minute: state.minute + 14 * MINUTES_PER_HOUR });
    expect(noon.rooms[living]).toBeGreaterThan(67);
  });

  test('the boiler cycles when the house takes less than its lowest fire, and not in deep cold', () => {
    const burns = (outdoorF: number) => {
      const { world, state, inputs } = running(builtHouse(), outdoorF, { days: 1 });
      return watch(world, state, inputs, MINUTES_PER_DAY).burns.length;
    };
    expect(burns(45)).toBeGreaterThan(5);
    expect(burns(0)).toBe(0);
  });

  test('heavier radiators slow the house down and leave what it needs alone', () => {
    const [light, heavy] = [builtHouse(), builtHouse({ radiator_water: 'more' })].map(modelOf);
    if (!(light && heavy)) throw new Error('No models');
    expect(coldestDay(heavy).heat).toEqual(coldestDay(light).heat);
    const held = (model: typeof light) =>
      worldOf(model).emitters.reduce((sum, e) => sum + e.capacity, 0);
    expect(held(heavy)).toBeGreaterThan(held(light));
  });
});
