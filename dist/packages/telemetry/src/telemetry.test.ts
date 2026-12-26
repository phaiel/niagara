import { houses } from '@niagara/house';
import { describe, expect, test } from 'vitest';
import {
  type BurnerPoll,
  circuitSignals,
  cyclesFrom,
  deriveHeat,
  parseValue,
  type Reading,
  signalsOf,
  statusOf,
} from './index.ts';

const house = houses()[0];
if (!house) throw new Error('No house');
const NOW = new Date('2026-12-25T12:00:00Z');
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000).toISOString();
const reading = (signal: string, value: number | null, seconds = 0): Reading => ({
  signal,
  at: ago(seconds),
  value,
  quality: value === null ? 'invalid' : 'good',
});

describe('signals', () => {
  const signals = signalsOf(house);

  test('every id is used once', () => {
    expect(new Set(signals.map((s) => s.id)).size).toBe(signals.length);
  });

  test('every thermostat reports a temperature on its own topic', () => {
    const rear = signals.find((s) => s.id === 'rear_room.temperature');
    expect(rear?.source).toEqual({ kind: 'mqtt', topic: 'niagara/rear_room/temperature' });
  });
});

describe('parsing', () => {
  test.each([
    ['ON', 1],
    ['closed', 0],
    [true, 1],
    ['maybe', null],
  ])('on/off %s', (raw, value) => {
    expect(parseValue(null, raw)).toBe(value);
  });
  test.each([
    ['68.5', 68.5],
    [0, 0],
    ['', null],
    ['NaN', null],
    [true, null],
  ])('number %s', (raw, value) => {
    expect(parseValue('°F', raw)).toBe(value);
  });
});

test.each([
  [undefined, 'unknown'],
  [reading('x', 1, 100), 'ok'],
  [reading('x', 1, 400), 'stale'],
  [reading('x', null), 'fault'],
])('status %#', (value, status) => {
  expect(statusOf(value, 120, NOW)).toBe(status);
});

describe('circuit heat', () => {
  const ids = circuitSignals('cast_iron');
  const latest = (age: number) =>
    new Map(
      [reading(ids.flow, 1.65, age), reading(ids.supply, 109), reading(ids.return, 96)].map((r) => [
        r.signal,
        r,
      ]),
    );

  test('is 500 × gpm × °F', () => {
    expect(deriveHeat(house, latest(10), NOW)).toEqual([
      { signal: ids.heat, at: NOW.toISOString(), value: 500 * 1.65 * 13, quality: 'estimated' },
    ]);
  });
  test('is left out when a reading is old', () => {
    expect(deriveHeat(house, latest(200), NOW)).toEqual([]);
  });
});

describe('burner cycles', () => {
  const poll = (minutes: number, burning: boolean, starts: number | null): BurnerPoll => ({
    at: ago((60 - minutes) * 60),
    burning,
    starts,
  });

  test('a burn seen from start to stop is complete', () => {
    const cycles = cyclesFrom(
      [poll(0, false, 5), poll(2, true, 6), poll(4, true, 6), poll(6, false, 6)],
      300,
    );
    expect(cycles).toEqual([{ startedAt: ago(58 * 60), stoppedAt: ago(54 * 60), complete: true }]);
  });
  test('a burn already going at the first poll is not', () => {
    expect(cyclesFrom([poll(0, true, 6), poll(2, false, 6)], 300)[0]?.complete).toBe(false);
  });
  test('a gap in the polls ends a burn without a length', () => {
    const cycles = cyclesFrom([poll(0, false, 5), poll(2, true, 6), poll(20, true, 6)], 300);
    expect(cycles.map((c) => c.complete)).toEqual([false, false]);
  });
  test('the start counter exposes a burn between polls', () => {
    const cycles = cyclesFrom([poll(0, false, 5), poll(2, true, 6), poll(4, true, 7)], 300);
    expect(cycles.map((c) => c.complete)).toEqual([false, false]);
  });
});
