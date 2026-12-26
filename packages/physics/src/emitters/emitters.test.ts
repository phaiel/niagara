import type { Radiator, WarmFloor } from '@niagara/house';
import { expect, test } from 'vitest';
import { radiatorOutput } from './radiator.ts';
import { warmFloorOutput } from './warmFloor.ts';

const radiator = (rating: Radiator['rating']): Radiator => ({
  kind: 'radiator',
  id: 'r',
  name: 'Radiator',
  valve: null,
  wall: 'front',
  at: [0, 0],
  size: { length: 1, height: 1, depth: 1 },
  rating,
  holds: null,
});
const floor: WarmFloor = {
  kind: 'floor',
  id: 'f',
  name: 'Floor',
  valve: null,
  build: 'warmboard',
  panels: [[0, 0, 10, 10]],
  tubesAlong: 'depth',
};

test('a panel gives its rated watts at its rated conditions', () => {
  expect(
    radiatorOutput(radiator({ type: 'watts', wattsAtDt50: 1000, exponent: 1.3 }), 158, 68),
  ).toBeCloseTo(3412);
});

test('sections come from the EDR table at 150 Btu/h each', () => {
  const rating = {
    type: 'sections',
    pattern: 'column',
    count: 4,
    heightIn: 38,
    sections: 8,
  } as const;
  expect(radiatorOutput(radiator(rating), 170, 70)).toBeCloseTo(8 * 8 * 150);
});

test('an unmeasured radiator has no output to report', () => {
  expect(radiatorOutput(radiator(null), 150, 68)).toBeNull();
});

test('a floor gives no more than its surface limit allows', () => {
  expect(warmFloorOutput(floor, 180, 68)).toBeCloseTo(((85 - 68) / 0.5) * 100);
});

test('floor under a cabinet gives less', () => {
  const half = { ...floor, open: [[0, 0, 5, 10] as [number, number, number, number]] };
  expect(warmFloorOutput(half, 80, 68)).toBeLessThan(warmFloorOutput(floor, 80, 68));
});
