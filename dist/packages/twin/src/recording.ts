import { MINUTES_PER_DAY, SECONDS_PER_MINUTE } from '@niagara/basics';
import { MISSED_REPORTS } from './settings.ts';

/** What one signal said and when, in minutes from the start of the recording, oldest first. */
export type Samples = { at: number[]; values: number[] };

/** A stretch of a house's readings, a whole number of days long. Real or simulated, nothing here can tell. */
export type Recording = {
  startMs: number;
  days: number;
  samples: ReadonlyMap<string, Samples>;
};

/** A signal minute by minute. A minute nobody reported on still has a value, the best there is, and is not `known`. */
export type Track = { values: Float64Array; known: Uint8Array };

/** Between two readings a temperature is on its way from one to the other; a valve or a setpoint stays where it was. */
export type Between = 'moves' | 'stays';

type Pair = { minute: number; from: number; to: number };

/** The value at a minute between the readings numbered `from` and `to`, and how long nobody reported around it. */
function valueBetween({ at, values }: Samples, { minute, from, to }: Pair, between: Between) {
  const [start, end] = [at[from] ?? 0, at[to] ?? 0];
  const [a, b] = [values[from] ?? 0, values[to] ?? 0];
  if (minute < start) return { value: a, silence: Number.POSITIVE_INFINITY };
  if (between === 'stays' || from === to) return { value: a, silence: minute - start };
  return { value: a + ((b - a) * (minute - start)) / (end - start), silence: end - start };
}

export type Reported = { signal: string; everySeconds: number; between: Between };

/** Null when the signal said nothing at all. */
export function trackOf(recording: Recording, reported: Reported): Track | null {
  const samples = recording.samples.get(reported.signal);
  if (!samples?.at.length) return null;
  const minutes = recording.days * MINUTES_PER_DAY;
  const patience = (MISSED_REPORTS * reported.everySeconds) / SECONDS_PER_MINUTE;
  const track = { values: new Float64Array(minutes), known: new Uint8Array(minutes) };
  const last = samples.at.length - 1;
  let from = 0;
  for (let minute = 0; minute < minutes; minute++) {
    while (from < last && (samples.at[from + 1] ?? 0) <= minute) from++;
    const pair = { minute, from, to: Math.min(from + 1, last) };
    const { value, silence } = valueBetween(samples, pair, reported.between);
    track.values[minute] = value;
    track.known[minute] = silence <= patience ? 1 : 0;
  }
  return track;
}

/** The first track's word, or the second's for the minutes when only that is known. */
export function preferring(first: Track | null, second: Track | null): Track | null {
  if (!(first && second)) return first ?? second;
  const useSecond = (i: number) => !first.known[i] && Boolean(second.known[i]);
  return {
    values: first.values.map((value, i) => (useSecond(i) ? (second.values[i] ?? value) : value)),
    known: first.known.map((known, i) => (useSecond(i) ? 1 : known)),
  };
}

/** The share of the minutes from `from` up to `to` that a track knows. */
export function knownShare(track: Track | null, from: number, to: number): number {
  if (!track) return 0;
  let known = 0;
  for (let i = from; i < to; i++) known += track.known[i] ?? 0;
  return known / (to - from);
}
