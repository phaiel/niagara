import { SECONDS_PER_MINUTE } from '@niagara/basics';
import type { BurnerPoll, Event, HistoryPoint, Reading } from '@niagara/telemetry';
import type { Samples } from '@niagara/twin';
import type { Database } from './connect.ts';

/** Everything the program asks of its storage. */
export type Store = {
  save: (readings: Reading[]) => Promise<void>;
  /** The newest reading of each signal that has one. */
  latest: (signals: string[]) => Promise<Reading[]>;
  /** Averages over equal stretches, by signal. */
  history: (signals: string[], range: Range) => Promise<Record<string, HistoryPoint[]>>;
  /** The latest changes of on/off points, newest first. */
  events: (signals: string[], limit: number) => Promise<Event[]>;
  /** The burner and its start counter at each poll, oldest first. */
  burnerPolls: (names: { burning: string; starts: string }, since: Date) => Promise<BurnerPoll[]>;
  /** Every usable reading, as minutes after `from` and values. */
  samples: (signals: string[], range: { from: Date; to: Date }) => Promise<Map<string, Samples>>;
};

export type Range = { from: Date; to: Date; bucketSeconds: number };

const EVENT_DAYS = 7;

export function createStore(sql: Database): Store {
  return {
    async save(readings) {
      if (!readings.length) return;
      await sql`INSERT INTO reading ${sql(readings, 'signal', 'at', 'value', 'quality')} ON CONFLICT DO NOTHING`;
    },

    async latest(signals) {
      const rows = await sql<Row[]>`
        SELECT newest.* FROM unnest(${signals}::text[]) AS wanted(name)
        CROSS JOIN LATERAL (
          SELECT signal, at, value, quality FROM reading
          WHERE signal = wanted.name ORDER BY at DESC LIMIT 1
        ) AS newest`;
      return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
    },

    async history(signals, { from, to, bucketSeconds }) {
      const rows = await sql<{ signal: string; at: Date; value: number }[]>`
        SELECT signal, time_bucket(make_interval(secs => ${bucketSeconds}), at) AS at, avg(value) AS value
        FROM reading
        WHERE signal = ANY(${signals}) AND at >= ${from} AND at <= ${to} AND value IS NOT NULL
        GROUP BY 1, 2 ORDER BY 1, 2`;
      const series: Record<string, HistoryPoint[]> = Object.fromEntries(
        signals.map((s) => [s, []]),
      );
      for (const { signal, at, value } of rows)
        series[signal]?.push({ at: at.toISOString(), value });
      return series;
    },

    async events(signals, limit) {
      const rows = await sql<{ signal: string; at: Date; value: number }[]>`
        SELECT signal, at, value FROM (
          SELECT signal, at, value, lag(value) OVER (PARTITION BY signal ORDER BY at) AS previous
          FROM reading
          WHERE signal = ANY(${signals}) AND value IS NOT NULL
            AND at > now() - make_interval(days => ${EVENT_DAYS})
        ) AS paired
        WHERE value <> previous ORDER BY at DESC, signal LIMIT ${limit}`;
      return rows.map(({ signal, at, value }) => ({
        signal,
        at: at.toISOString(),
        on: value === 1,
      }));
    },

    async samples(signals, { from, to }) {
      const rows = await sql<({ signal: string } & Samples)[]>`
        SELECT signal, array_agg(value ORDER BY at) AS values,
          array_agg((EXTRACT(EPOCH FROM at - ${from}::timestamptz) / ${SECONDS_PER_MINUTE})::float8 ORDER BY at) AS at
        FROM reading
        WHERE signal = ANY(${signals}) AND at >= ${from} AND at < ${to} AND value IS NOT NULL
        GROUP BY signal`;
      return new Map(rows.map(({ signal, at, values }) => [signal, { at, values }]));
    },

    async burnerPolls({ burning, starts }, since) {
      const rows = await sql<{ at: Date; burning: number; starts: number | null }[]>`
        SELECT burner.at, burner.value AS burning, counter.value AS starts
        FROM reading AS burner LEFT JOIN reading AS counter
          ON counter.at = burner.at AND counter.signal = ${starts}
        WHERE burner.signal = ${burning} AND burner.at >= ${since} AND burner.value IS NOT NULL
        ORDER BY burner.at`;
      return rows.map((row) => ({
        at: row.at.toISOString(),
        burning: row.burning === 1,
        starts: row.starts,
      }));
    },
  };
}

type Row = { signal: string; at: Date; value: number | null; quality: Reading['quality'] };
