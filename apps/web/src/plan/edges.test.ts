import { type House, houses } from '@niagara/house';
import { expect, test } from 'vitest';
import { cutDoors, type Edge, outlineEdges, wallEdges } from './edges.ts';

const today = houses().find((h) => h.id === 'today') as House;
const lengthOf = (edges: Edge[]) => edges.reduce((sum, e) => sum + e.span[1] - e.span[0], 0);

test('the brick walls run all the way round the first floor', () => {
  const outer = wallEdges(today, 1).filter((e) => e.outer);
  const left = outer.filter((e) => e.axis === 'x' && e.line === 0.74);
  expect(lengthOf(left)).toBeCloseTo(49.77 - 9.2);
  expect(left[0]?.depth).toBeCloseTo(-0.74);
});

test('the wall between the living room and the sunroom is an outer one', () => {
  const shared = wallEdges(today, 1).filter((e) => e.axis === 'd' && e.line === 9.2);
  expect(shared.every((e) => e.outer)).toBe(true);
});

test('there is no wall between the rectangles of one area', () => {
  const inside = wallEdges(today, 1).filter((e) => e.axis === 'd' && e.line === 43.35);
  expect(inside).toEqual([]);
});

test('a doorway is cut out of its wall', () => {
  const wall: Edge = { axis: 'x', line: 5, span: [0, 10], depth: 0, outer: false };
  const door = { axis: 'x', line: 5, span: [4, 7] } as {
    axis: 'x';
    line: number;
    span: [number, number];
  };
  expect(cutDoors(wall, [door]).map((e) => e.span)).toEqual([
    [0, 4],
    [7, 10],
  ]);
});

test('the line around an L-shaped area has no seam across it', () => {
  const edges = outlineEdges([
    [0, 0, 10, 5],
    [0, 5, 4, 9],
  ]);
  expect(lengthOf(edges)).toBe(2 * (10 + 9));
  expect(edges.filter((e) => e.axis === 'd' && e.line === 5).map((e) => e.span)).toEqual([[4, 10]]);
});
