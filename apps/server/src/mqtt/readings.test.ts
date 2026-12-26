import type { Signal } from '@niagara/telemetry';
import { expect, test } from 'vitest';
import { readingFrom } from './readings.ts';

const NOW = new Date('2026-12-25T12:00:00.000Z');
const temperature: Signal = {
  id: 'living.temperature',
  label: 'Living temperature',
  unit: '°F',
  source: { kind: 'mqtt', topic: 'niagara/living/temperature' },
  everySeconds: 180,
};
const read = (payload: string, retained = false) =>
  readingFrom(temperature, { payload, retained }, NOW);

test('a bare number is read as of now', () => {
  expect(read('70.8')).toMatchObject({ value: 70.8, at: NOW.toISOString(), quality: 'good' });
});
test('a message may carry its own time', () => {
  expect(read('{"value":70.8,"ts":"2026-12-25T11:59:00Z"}')?.at).toBe('2026-12-25T11:59:00Z');
});
test('a retained message without a time is dropped', () => {
  expect(read('70.8', true)).toBeNull();
});
test('nonsense is kept as an invalid reading', () => {
  expect(read('warm')).toMatchObject({ value: null, quality: 'invalid' });
});
