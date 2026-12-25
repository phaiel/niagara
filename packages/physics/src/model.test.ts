import { type House, houses } from '@niagara/house';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  calibrationFactor,
  coldestDay,
  flowsByArea,
  type HeatModel,
  heatModel,
  temperatureMap,
  usuallyShut,
  warmSurfaces,
  wholeHouseLoss,
} from './index.ts';

const total = (values: Iterable<number>) => [...values].reduce((sum, v) => sum + v, 0);
const theHouse = (choice = {}): House => {
  const house = houses(choice).find((h) => h.id === 'today');
  if (!house) throw new Error('No house today');
  return house;
};

/** The first app solved the soil at outdoor temperature. Holding that here compares like with like. */
const COLDEST = { outdoorF: -10, groundF: -10 };
const READING_DAY_F = 38;

describe('against the first app, soil as cold as the air', () => {
  // Btu/h at −10 °F from dist/lib/heatflow.js at c98418f, which took its walls from the 3D mesh.
  const FIRST_APP = {
    living: 14203,
    laundry: 6688,
    first_bath: 1298,
    rear_room: 4484,
    front_bedroom: 2304,
    left_bedroom: 3012,
    right_bedroom: 2345,
    second_bath: 3048,
  };
  const FIRST_APP_SETTLED = { sunroom: 2.1, stairs: 62, second_hall: 62.4, left_closet: 57.6 };
  let state: ReturnType<typeof coldestDay>;

  beforeAll(() => {
    const house = theHouse();
    state = coldestDay(heatModel(house, calibrationFactor(house, READING_DAY_F)), COLDEST);
  });

  test('the whole house loses 527 Btu/h·°F', () => {
    const house = theHouse();
    const factor = calibrationFactor(house, READING_DAY_F);
    expect(factor * wholeHouseLoss(house, 1, { outdoorF: 0, groundF: 0 })).toBeCloseTo(527, 0);
  });

  test.each(Object.entries(FIRST_APP))('%s needs the same heat, within 3%%', (area, btuh) => {
    expect((state.heat.get(area) ?? 0) / btuh).toBeCloseTo(1, 1.2);
    expect(Math.abs((state.heat.get(area) ?? 0) / btuh - 1)).toBeLessThan(0.03);
  });

  test('the total is within 1%', () => {
    expect(Math.abs(total(state.heat.values()) / total(Object.values(FIRST_APP)) - 1)).toBeLessThan(
      0.01,
    );
  });

  test.each(Object.entries(FIRST_APP_SETTLED))('%s settles within a degree', (area, f) => {
    expect(Math.abs((state.temperatures.get(area) ?? 0) - f)).toBeLessThan(1);
  });
});

test('the planned house needs the same as in the first app, within 3%', () => {
  const planned = houses().find((h) => h.id === 'planned');
  if (!planned) throw new Error('No planned house');
  const model = heatModel(planned, calibrationFactor(theHouse(), READING_DAY_F));
  expect(Math.abs(total(coldestDay(model, COLDEST).heat.values()) / 30_305 - 1)).toBeLessThan(0.03);
});

describe('the coldest day', () => {
  let model: HeatModel;
  beforeAll(() => {
    const house = theHouse();
    model = heatModel(house, calibrationFactor(house));
  });

  test('all heat put in leaves the house', () => {
    const state = coldestDay(model);
    const flows = flowsByArea(model.network, state);
    const outdoors = total([...flows.values()].flatMap((f) => [...f.outdoors.values()]));
    const buffers = total(
      [...flows.values()].flatMap((f) => [f.areas.get('basement') ?? 0, f.areas.get('attic') ?? 0]),
    );
    const supplied = total(state.heat.values()) + total(model.gains.values());
    expect(outdoors + buffers).toBeCloseTo(supplied, 0);
  });

  test('held areas are at the indoor temperature', () => {
    const { heat, temperatures } = coldestDay(model);
    for (const area of heat.keys()) expect(temperatures.get(area)).toBeCloseTo(68, 6);
  });

  test('warm soil keeps the basement above freezing', () => {
    expect(coldestDay(model).temperatures.get('basement')).toBeGreaterThan(32);
  });

  test('opening the bath door to a cold hall costs the bath heat', () => {
    const shut = usuallyShut(model.house);
    const closed = coldestDay(model, undefined, new Set([...shut, 'second_hall~second_bath']));
    const open = coldestDay(model, undefined, shut);
    expect(open.heat.get('second_bath')).toBeGreaterThan(closed.heat.get('second_bath') ?? 0);
  });

  test('insulating the attic saves heat upstairs', () => {
    const better = heatModel(theHouse({ atticInsulation: 'r49' }), calibrationFactor(theHouse()));
    expect(coldestDay(better).heat.get('second_bath')).toBeLessThan(
      coldestDay(model).heat.get('second_bath') ?? 0,
    );
  });

  test('the temperature map averages what each thermostat holds', () => {
    const state = coldestDay(model);
    const heating = new Set(state.heat.keys());
    const map = temperatureMap(model, state, {
      shut: usuallyShut(model.house),
      warm: warmSurfaces(model.house, state, heating),
    });
    const cells = model.network.grid.cellsOf.get('left_bedroom') ?? [];
    expect(total(cells.map((k) => map[k] ?? 0)) / cells.length).toBeCloseTo(68, 0);
  });
});
