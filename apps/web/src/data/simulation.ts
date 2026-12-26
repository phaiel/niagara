// Answers the questions the server answers, from a simulated run. Shown only when Simulation is picked, never stored.
import {
  BOILER,
  type Cycle,
  cyclesFrom,
  type Event,
  type HistoryPoint,
  type Latest,
  signalsOf,
} from '@niagara/telemetry';
import type { Scenario } from './scenario.ts';
import { type Run, runFor } from './simulatedRun.ts';

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const POINTS = 96;
const SHOWN_EVENTS = 50;

/** Which house is living through what. */
export type Simulated = { houseId: string; scenario: Scenario };

const during = ({ houseId, scenario }: Simulated, hours: number, now: Date) =>
  runFor(houseId, scenario, Math.ceil(hours / HOURS_PER_DAY), now);

const timeOf = ({ startMs }: Run, minute: number) =>
  new Date(startMs + minute * MS_PER_MINUTE).toISOString();

export async function simulateLatest(simulated: Simulated, now: Date): Promise<Latest> {
  const run = await during(simulated, HOURS_PER_DAY, now);
  const at = timeOf(run, run.state.minute);
  const readings = [...run.series].map(([signal, values]) => ({
    signal,
    at,
    value: values.at(-1) ?? null,
    quality: 'good' as const,
  }));
  return { readings, sources: [] };
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

export async function simulateHistory(
  simulated: Simulated,
  signals: string[],
  hours: number,
  now: Date,
): Promise<Record<string, HistoryPoint[]>> {
  const run = await during(simulated, hours, now);
  const from = run.state.minute - hours * MINUTES_PER_HOUR;
  const width = (hours * MINUTES_PER_HOUR) / POINTS;
  const points = (values: number[]) =>
    Array.from({ length: POINTS }, (_, i): HistoryPoint => {
      const start = Math.round(from + i * width);
      const bucket = values.slice(start, Math.max(start + 1, Math.round(start + width)));
      return { at: timeOf(run, start), value: mean(bucket) };
    });
  return Object.fromEntries(signals.map((s) => [s, points(run.series.get(s) ?? [])]));
}

export async function simulateEvents(simulated: Simulated, now: Date): Promise<Event[]> {
  const run = await during(simulated, HOURS_PER_DAY, now);
  const onOff = signalsOf(run.world.house).filter((s) => s.unit === null);
  const events = onOff.flatMap(({ id }) => {
    const values = run.series.get(id) ?? [];
    return values.flatMap((value, minute) =>
      minute > 0 && value !== values[minute - 1] ? [{ minute, signal: id, on: value === 1 }] : [],
    );
  });
  return events
    .sort((a, b) => b.minute - a.minute)
    .slice(0, SHOWN_EVENTS)
    .map(({ minute, signal, on }) => ({ at: timeOf(run, minute), signal, on }));
}

export async function simulateCycles(
  simulated: Simulated,
  hours: number,
  now: Date,
): Promise<Cycle[]> {
  const run = await during(simulated, hours, now);
  const from = run.state.minute - hours * MINUTES_PER_HOUR;
  const starts = run.series.get(BOILER.starts) ?? [];
  const polls = (run.series.get(BOILER.burning) ?? []).map((burning, minute) => ({
    at: timeOf(run, minute),
    burning: burning === 1,
    starts: starts[minute] ?? null,
  }));
  return cyclesFrom(polls.slice(from), MINUTES_PER_HOUR);
}
