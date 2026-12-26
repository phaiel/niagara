import { areaSignals, BOILER, valveSignal } from '@niagara/telemetry';
import { expect, test } from 'vitest';
import { type Scenario, USUAL } from './scenario.ts';
import { simulateCycles, simulateHistory, simulateLatest } from './simulation.ts';

const NOW = new Date('2026-12-25T21:15:00-05:00');
const living = (scenario: Partial<Scenario> = {}) => ({
  houseId: 'today',
  scenario: { ...USUAL, ...scenario },
  traits: {},
});
const valuesOf = async (simulated: ReturnType<typeof living>, now = NOW) =>
  new Map((await simulateLatest(simulated, now)).readings.map((r) => [r.signal, r.value ?? 0]));

test('it gives every signal the house reports', async () => {
  const values = await valuesOf(living());
  for (const signal of [BOILER.gasToday, areaSignals('laundry').call, valveSignal('living_valve')])
    expect(values.has(signal)).toBe(true);
});

test('an hour later it has carried on, not started again', async () => {
  const before = await valuesOf(living());
  const later = await valuesOf(living(), new Date(NOW.getTime() + 3_600_000));
  const hours = (later.get(BOILER.hours) ?? 0) - (before.get(BOILER.hours) ?? 0);
  expect(hours).toBeGreaterThanOrEqual(0);
  expect(hours).toBeLessThanOrEqual(1);
});

test('a colder day burns more gas', async () => {
  const mild = await valuesOf(living());
  const cold = await valuesOf(living({ weather: 'coldest' }));
  expect(cold.get(BOILER.gasToday)).toBeGreaterThan(2 * (mild.get(BOILER.gasToday) ?? 0));
});

test('a house that readings say is tighter burns less', async () => {
  const described = await valuesOf(living({ weather: 'cold' }));
  const tighter = await valuesOf({ ...living({ weather: 'cold' }), traits: { heat_loss: 0.7 } });
  expect(tighter.get(BOILER.gasToday)).toBeLessThan(0.85 * (described.get(BOILER.gasToday) ?? 0));
});

test('a clear sky saves gas', async () => {
  const dull = await valuesOf(living());
  const clear = await valuesOf(living({ sky: 'clear' }));
  expect(clear.get(BOILER.gasToday)).toBeLessThan(dull.get(BOILER.gasToday) ?? 0);
});

test('a night setback shows in the history', async () => {
  const signal = areaSignals('living').temperature;
  const history = await simulateHistory(living({ setback: 'eight' }), [signal], 24, NOW);
  const values = (history[signal] ?? []).map((p) => p.value);
  expect(values).toHaveLength(96);
  expect(Math.min(...values)).toBeLessThan(65);
  expect(Math.max(...values)).toBeGreaterThan(67);
});

test('burns that were seen whole say how long they were', async () => {
  const cycles = await simulateCycles(living({ weather: 'spring' }), 24, NOW);
  expect(cycles.length).toBeGreaterThan(5);
  const whole = cycles.filter((c) => c.complete && c.stoppedAt);
  expect(whole.length).toBeGreaterThanOrEqual(cycles.length - 2);
});
