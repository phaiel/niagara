import { describe, expect, test } from 'vitest';
import { House, type HouseInput, houses } from '../index.ts';
import { BASE } from './niagara/assumptions.ts';
import { today } from './niagara/today/index.ts';

const problems = (change: (house: HouseInput) => HouseInput): string[] => {
  const result = House.safeParse(change(today(BASE)));
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};
const changeArea =
  (id: string, change: Partial<HouseInput['areas'][number]>) => (house: HouseInput) => ({
    ...house,
    areas: house.areas.map((area) => (area.id === id ? { ...area, ...change } : area)),
  });

test('every house is valid', () => {
  expect(houses().map((house) => house.id)).toContain('today');
});

describe('a house is refused when', () => {
  test('some floor belongs to no area', () => {
    const smaller = { outline: { level: 1, rects: [[21.85, 34.6, 25, 37.5]] } } as const;
    expect(
      problems(
        changeArea('fridge', { outline: { ...smaller.outline, rects: [[21.85, 34.6, 25, 37.5]] } }),
      ),
    ).toEqual(['First floor: 1.5 ft² belongs to no area']);
  });

  test('two areas cover the same floor', () => {
    const wider = {
      level: 1,
      rects: [[21, 34.6, 25.5, 37.5]] as [number, number, number, number][],
    };
    expect(problems(changeArea('fridge', { outline: wider }))).toContain(
      'coat_closet and fridge cover the same floor',
    );
  });

  test('an emitter names a valve that does not exist', () => {
    const laundry = today(BASE).areas.find((a) => a.id === 'laundry');
    const emitters = laundry?.emitters?.map((e) => ({ ...e, valve: 'nowhere' })) ?? [];
    expect(problems(changeArea('laundry', { emitters }))).toEqual([
      'laundry_floor is on unknown valve nowhere',
    ]);
  });

  test('a wall borders an unknown area', () => {
    const surfaces = [{ kind: 'floor', construction: 'first_floor', beyond: 'cellar' }] as const;
    expect(problems(changeArea('fridge', { surfaces: [...surfaces] }))).toEqual([
      'Unknown area cellar',
    ]);
  });
});

test('an emitter may wait for its valve to be found', () => {
  const [house] = houses();
  const bath = house?.areas.find((a) => a.id === 'second_bath');
  expect(bath?.emitters.map((e) => e.valve)).toEqual([null]);
});

test('three radiators share the living valve', () => {
  const [house] = houses();
  const living = house?.areas.find((a) => a.id === 'living');
  expect(living?.emitters.map((e) => e.valve)).toEqual(Array(3).fill('living_valve'));
});
