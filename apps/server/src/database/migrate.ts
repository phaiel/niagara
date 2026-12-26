import { readdir } from 'node:fs/promises';
import type { Log } from '../log.ts';
import type { Database } from './connect.ts';

const FOLDER = new URL('./migrations/', import.meta.url);
/** Any fixed number: it keeps two starting servers from migrating at once. */
const LOCK = 2166;

/** Runs each migration once, in the order of its number. A file that has run is never edited; add another. */
export async function migrate(database: Database, log: Log): Promise<void> {
  const files = (await readdir(FOLDER)).filter((name) => name.endsWith('.sql')).sort();
  await database.begin(async (sql) => {
    await sql`SELECT pg_advisory_xact_lock(${LOCK})`;
    await sql`CREATE TABLE IF NOT EXISTS migration (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
    const done = new Set((await sql`SELECT name FROM migration`).map((row) => row.name));
    for (const name of files.filter((file) => !done.has(file))) {
      await sql.file(new URL(name, FOLDER).pathname);
      await sql`INSERT INTO migration (name) VALUES (${name})`;
      log.info({ migration: name }, 'migrated');
    }
  });
}
