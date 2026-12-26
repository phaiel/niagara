import { Trial } from '@niagara/telemetry';
import type { Database } from './connect.ts';

/** What has been learned about the house, by the description it was learned against. */
export type Tunings = {
  save: (basis: string, trial: Trial) => Promise<void>;
  /** The newest that was adopted. */
  current: (basis: string) => Promise<Trial | null>;
  /** Newest first. */
  recent: (basis: string, limit: number) => Promise<Trial[]>;
  lastMadeAt: (basis: string) => Promise<Date | null>;
};

type Row = {
  trainedFrom: Date;
  testedFrom: Date;
  testedTo: Date;
  adopted: boolean;
  traits: unknown;
  before: unknown;
  after: unknown;
};

const trialOf = (row: Row): Trial =>
  Trial.parse({
    ...row,
    trainedFrom: row.trainedFrom.toISOString(),
    testedFrom: row.testedFrom.toISOString(),
    testedTo: row.testedTo.toISOString(),
  });

export function createTunings(sql: Database): Tunings {
  const columns = sql`trained_from AS "trainedFrom", tested_from AS "testedFrom", tested_to AS "testedTo",
    adopted, traits, before, after`;
  return {
    async save(basis, { trainedFrom, testedFrom, testedTo, adopted, traits, before, after }) {
      await sql`
        INSERT INTO tuning (basis, trained_from, tested_from, tested_to, adopted, traits, before, after)
        VALUES (${basis}, ${trainedFrom}, ${testedFrom}, ${testedTo}, ${adopted},
          ${sql.json(traits)}, ${sql.json(before)}, ${sql.json(after)})`;
    },

    async current(basis) {
      const [row] = await sql<Row[]>`
        SELECT ${columns} FROM tuning WHERE basis = ${basis} AND adopted ORDER BY made_at DESC LIMIT 1`;
      return row ? trialOf(row) : null;
    },

    async recent(basis, limit) {
      const rows = await sql<Row[]>`
        SELECT ${columns} FROM tuning WHERE basis = ${basis} ORDER BY made_at DESC LIMIT ${limit}`;
      return rows.map(trialOf);
    },

    async lastMadeAt(basis) {
      const [row] = await sql<{ at: Date | null }[]>`
        SELECT max(made_at) AS at FROM tuning WHERE basis = ${basis}`;
      return row?.at ?? null;
    },
  };
}
