import { houses } from '@niagara/house';
import { expect, test } from 'vitest';
import { calibratedModel, coldestDay, tuned } from './model.ts';
import { worldOf } from './time/world.ts';
import { traitsOf } from './traits.ts';

const house = houses()[0];
if (!house) throw new Error('No house');
const model = calibratedModel(house);
const total = (values: Iterable<number>) => [...values].reduce((sum, v) => sum + v, 0);
const outputs = (m: typeof model) =>
  new Map(worldOf(m).emitters.map((e) => [e.id, e.output(120, 68)]));

test('a rated radiator cannot be tuned, and an unmeasured one can', () => {
  const ids = traitsOf(house).map((t) => t.id);
  expect(ids).toContain('rear_room_radiator.output');
  expect(ids).not.toContain('regent.output');
  const nowRated = {
    ...house,
    areas: house.areas.map((a) => ({
      ...a,
      emitters: a.emitters.map((e) =>
        e.kind === 'radiator'
          ? { ...e, rating: { type: 'watts' as const, wattsAtDt50: 900, exponent: 1.3 } }
          : e,
      ),
    })),
  };
  expect(traitsOf(nowRated).filter((t) => t.id.includes('radiator'))).toEqual([]);
});

test('traits of 1 change nothing', () => {
  const same = tuned(model, Object.fromEntries(traitsOf(house).map((t) => [t.id, 1])));
  const [a, b] = [model, same].map((m) => JSON.stringify(worldOf(m)));
  expect(b).toBe(a);
});

test('a tighter house needs less heat, and its radiators stay the size they were', () => {
  const tight = tuned(model, { heat_loss: 0.8 });
  expect(total(coldestDay(tight).heat.values())).toBeLessThan(
    0.82 * total(coldestDay(model).heat.values()),
  );
  expect(outputs(tight)).toEqual(outputs(model));
});

test('one radiator can be bigger than it was taken to be', () => {
  const bigger = outputs(tuned(model, { 'rear_room_radiator.output': 1.5 }));
  for (const [id, btuh] of outputs(model))
    expect(bigger.get(id)).toBeCloseTo(btuh * (id === 'rear_room_radiator' ? 1.5 : 1), 6);
});

test('tuning a tuned house starts from the described one, so nothing is counted twice', () => {
  const twice = tuned(tuned(model, { heat_loss: 0.5, gains: 2 }), { heat_loss: 0.8 });
  const once = tuned(model, { heat_loss: 0.8 });
  expect(twice.paths).toEqual(once.paths);
  expect(twice.gains).toEqual(once.gains);
});

test('what one house was taught about a part another house does not have is left out', () => {
  expect(JSON.stringify(worldOf(tuned(model, { 'gone.output': 3 })))).toBe(
    JSON.stringify(worldOf(model)),
  );
});
