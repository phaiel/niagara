import { describe, expect, test } from 'vitest';
import { evaluate, hasNickel } from '../scripts/nickel.ts';
import { houses, questionsOf } from './index.ts';

const today = (answers = {}) => {
  const house = houses(answers).find((h) => h.id === 'today');
  if (!house) throw new Error('No house today');
  return house;
};

test('an emitter may wait for its valve to be found', () => {
  const bath = today().areas.find((a) => a.id === 'second_bath');
  expect(bath?.emitters.map((e) => e.valve)).toEqual([null]);
});

test('three radiators share the living valve', () => {
  const living = today().areas.find((a) => a.id === 'living');
  expect(living?.emitters.map((e) => e.valve)).toEqual(Array(3).fill('living_valve'));
});

describe('answers', () => {
  test('change only what they are about, and never the house itself', () => {
    const before = structuredClone(today());
    const { constructions, ...rest } = today({ windows: 'single' });
    expect(constructions.window).toMatchObject({ name: 'Window', u: 0.89 });
    const { constructions: usual, ...usualRest } = today();
    expect(rest).toEqual(usualRest);
    expect({ ...constructions, window: usual.window }).toEqual(usual);
    expect(today()).toEqual(before);
  });

  test('add up: a foundation and its lining are two questions about one wall', () => {
    const { foundation } = today({
      foundation: 'brick',
      basement_walls: 'foam_2in',
    }).constructions;
    expect(foundation && 'layers' in foundation && foundation.layers.map((l) => l.name)).toEqual([
      'Brick',
      'Closed-cell foam',
    ]);
  });

  test('are refused when nobody offers them', () => {
    expect(() => today({ windows: 'triple' })).toThrow('windows has no answer called triple');
  });

  test('no two questions change the same place, or one inside the other', () => {
    for (const { id: house } of houses()) {
      const places = questionsOf(house).flatMap(({ id, options }) =>
        options.flatMap((o) => o.changes.map((c) => ({ id, path: c.path.join('/') }))),
      );
      const clashes = places.filter((a) =>
        places.some((b) => a.id !== b.id && `${b.path}/`.startsWith(`${a.path}/`)),
      );
      expect(clashes).toEqual([]);
    }
  });

  test('a question the planned house has settled is not asked about it', () => {
    expect(questionsOf('today').map((q) => q.id)).toContain('attic');
    expect(questionsOf('planned').map((q) => q.id)).not.toContain('attic');
  });
});

/** Merges a layer onto today's house and gives what Nickel says about it. */
const problemWith = (layer: string) => {
  const result = evaluate(`
    (import "finish.ncl") ((import "niagara/today/house.ncl") & ${layer})
      | (import "schema/house.ncl").House`);
  return result.ok ? null : result.problem;
};

describe.skipIf(!hasNickel())('Nickel', () => {
  test('works out again what depends on a changed value', () => {
    const result = evaluate(`
      let house = (import "niagara/today/house.ncl") & { airChanges | force = 1.2 } in
      house.areas.basement.airCfm / (import "niagara/today/house.ncl").areas.basement.airCfm`);
    expect(result).toEqual({ ok: true, json: 2 });
  });

  test('lets a what-if replace a default answer, but not one a layer decided on', () => {
    const attic = (house: string) =>
      evaluate(`((import "niagara/${house}/house.ncl")
        & { assumptions.attic.answer | priority -1 = "r49" }).assumptions.attic.value`);
    expect(attic('today')).toEqual({ ok: true, json: 49 });
    expect(attic('planned')).toEqual({ ok: true, json: 30 });
  });

  test('accepts a new part merged into an area', () => {
    expect(
      problemWith(`{ areas.living.emitters.extra = (import "niagara/parts.ncl").radiator
        & { valve = "living_valve", wall = "back", at = [20, 34], size.length = 2 } }`),
    ).toBeNull();
  });

  test.each([
    ['two layers disagree', '{ airChanges = 0.5 }', 'non mergeable terms'],
    ['a field is misspelled', '{ areas.fridge.wals = {} }', 'has no field called `wals`'],
    ['a field is missing', '{ areas.den.name = "Den", areas.den.walls.a = {} }', 'needs `'],
    [
      'a wall faces nowhere',
      '{ areas.rear_room.walls.back.side | force = "north" }',
      'front, back',
    ],
    [
      'a rating is of no known kind',
      '{ areas.living.emitters.regent.rating | force = { type = "guess" } }',
      '`guess` is not one of',
    ],
    [
      'some floor belongs to no area',
      '{ areas.fridge.outline.rects | force = [[21.85, 34.6, 25, 37.5]] }',
      'First floor: 1.5 ft² belongs to no area',
    ],
    [
      'two areas cover the same floor',
      '{ areas.fridge.outline.rects | force = [[21, 34.6, 25.5, 37.5]] }',
      'coat_closet and fridge cover the same floor',
    ],
    [
      'an emitter names a valve that does not exist',
      '{ areas.laundry.emitters.laundry_floor.valve | force = "nowhere" }',
      'laundry_floor is on unknown valve nowhere',
    ],
    [
      'a surface borders an unknown area',
      '{ areas.fridge.surfaces.floor.beyond | force = "cellar" }',
      'Unknown area cellar',
    ],
    [
      'a wall is made of nothing known',
      '{ areas.rear_closet.walls.right.construction | force = "straw" }',
      'Unknown construction straw',
    ],
  ])('refuses a house when %s', (_, layer, problem) => {
    expect(problemWith(layer)).toContain(problem);
  });
});
