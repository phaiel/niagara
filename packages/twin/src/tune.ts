import { MINUTES_PER_DAY, MS_PER_MINUTE } from '@niagara/basics';
import type { House } from '@niagara/house';
import { calibratedModel, type HeatModel, type Traits, traitsOf, tuned } from '@niagara/physics';
import type { Trial, TunedTrait } from '@niagara/telemetry';
import { accuracyOf, clearlyBetter, heatShares, rootMeanSquare } from './accuracy.ts';
import { type Fit, leastSquares } from './leastSquares.ts';
import type { Recording } from './recording.ts';
import { comparableDays, type Misses, rehearse } from './rehearse.ts';
import { type Replay, replayOf } from './replay.ts';
import {
  MODEL_ERROR,
  MOST_ALIKE,
  RANGE_DEVIATIONS,
  STRAY,
  TEST_DAYS,
  TRAIN_DAYS,
} from './settings.ts';

// Traits are tuned as logarithms: half and double are then equally far from 1, and none can go below nothing.

type Kind = keyof typeof STRAY;
/** Every list of misses by name, rooms in °F and heat as shares. */
type Series = { name: string; kind: Kind; misses: number[] };

const seriesOf = (misses: Misses): Series[] => [
  ...[...misses.rooms].map(([name, list]) => ({ name, kind: 'room' as const, misses: list })),
  ...[...heatShares(misses)].map(([name, list]) => ({ name, kind: 'heat' as const, misses: list })),
];

/** How alike each miss is to the one before it: 0 for noise, near 1 for a slow drift. */
function alikeness(misses: number[]): number {
  const all = misses.reduce((sum, m) => sum + m * m, 0);
  const pairs = misses.slice(1).reduce((sum, m, i) => sum + m * (misses[i] ?? 0), 0);
  return all > 0 ? Math.min(MOST_ALIKE, Math.max(0, pairs / all)) : 0;
}

/**
 * How much one miss is worth as evidence. A model that is still off by some amount for hours on end has shown that once,
 * not every half hour, and `together` rooms that share their weather and walls have shown it once between them. Without
 * this the ranges would come out far too narrow.
 */
function strayOf({ kind, misses }: Series, together: number): number {
  const alike = alikeness(misses);
  const usual = Math.max(STRAY[kind].least, rootMeanSquare(misses));
  return usual * Math.sqrt((together * (1 + alike)) / (1 - alike));
}

/** How far each list of misses strays, by name. */
function straysOf(series: Series[]): Map<string, number> {
  const alongside = (kind: Kind) => series.filter((s) => s.kind === kind && s.misses.length).length;
  return new Map(series.map((s) => [s.name, strayOf(s, alongside(s.kind))]));
}

const traitsFrom = (ids: string[], x: number[]): Traits =>
  Object.fromEntries(ids.map((id, i) => [id, Math.exp(x[i] ?? 0)]));

/** Fits twice: first with a guess at how far readings stray, then with what the first fit left over. */
function fitted(model: HeatModel, replay: Replay, days: number[], from: Traits): Fit {
  const traits = traitsOf(model.house);
  const ids = traits.map((t) => t.id);
  const missesWith = (x: number[]) =>
    seriesOf(rehearse(tuned(model, traitsFrom(ids, x)), replay, days));
  const fit = (start: number[], stray: (series: Series) => number) =>
    leastSquares(
      (x) => missesWith(x).flatMap((s) => s.misses.map((miss) => miss / stray(s))),
      traits.map((t) => t.spread),
      start,
    );
  const start = ids.map((id) => Math.log(from[id] ?? 1));
  const first = fit(start, ({ kind }) => STRAY[kind].first);
  const strays = straysOf(missesWith(first.x));
  return fit(first.x, ({ name, kind }) => strays.get(name) ?? STRAY[kind].first);
}

function withRanges(house: House, { x, covariance }: Fit): TunedTrait[] {
  return traitsOf(house).map(({ id }, i) => {
    const middle = x[i] ?? 0;
    const either = RANGE_DEVIATIONS * Math.hypot(Math.sqrt(covariance[i]?.[i] ?? 0), MODEL_ERROR);
    return {
      id,
      value: Math.exp(middle),
      low: Math.exp(middle - either),
      high: Math.exp(middle + either),
    };
  });
}

export const NEEDED_DAYS = TRAIN_DAYS.min + TEST_DAYS;

export type Outcome = { days: number; trial: Trial | null };

/**
 * Learns the house from its readings and says whether the result beats what is in use, on days it did not learn from.
 * There is no trial while too few days can be used.
 */
export function tune(house: House, recording: Recording, current: Traits): Outcome {
  const replay = replayOf(house, recording);
  const days = comparableDays(replay);
  if (!replay.rooms.length || days.length < NEEDED_DAYS) return { days: days.length, trial: null };

  const tested = days.slice(-TEST_DAYS);
  const trained = days.slice(0, -TEST_DAYS).slice(-TRAIN_DAYS.max);
  const model = calibratedModel(house);
  const fit = fitted(model, replay, trained, current);
  const ids = traitsOf(house).map((t) => t.id);
  const score = (traits: Traits) => accuracyOf(rehearse(tuned(model, traits), replay, tested));
  const [before, after] = [score(current), score(traitsFrom(ids, fit.x))];
  if (!(before && after)) return { days: days.length, trial: null };

  const dayStart = (day = 0) =>
    new Date(recording.startMs + day * MINUTES_PER_DAY * MS_PER_MINUTE).toISOString();
  return {
    days: days.length,
    trial: {
      trainedFrom: dayStart(trained[0]),
      testedFrom: dayStart(tested[0]),
      testedTo: dayStart((tested.at(-1) ?? 0) + 1),
      traits: withRanges(house, fit),
      before,
      after,
      adopted: clearlyBetter(after, before),
    },
  };
}
