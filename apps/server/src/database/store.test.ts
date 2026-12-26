import type { Reading } from '@niagara/telemetry';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { testDatabaseUrl } from '../environment.ts';
import { createLog } from '../log.ts';
import { connect, type Database } from './connect.ts';
import { migrate } from './migrate.ts';
import { createStore, type Store } from './store.ts';

// Runs against a real TimescaleDB: npm run test:database. It empties the database it is given.
const url = testDatabaseUrl;

const minutesAgo = (minutes: number) =>
  new Date(Math.floor(Date.now() / 60_000 - minutes) * 60_000);
const reading = (signal: string, minutes: number, value: number | null): Reading => ({
  signal,
  at: minutesAgo(minutes).toISOString(),
  value,
  quality: value === null ? 'invalid' : 'good',
});

describe.runIf(url)('storage', () => {
  let database: Database;
  let store: Store;

  beforeAll(async () => {
    database = connect(url ?? '');
    const log = createLog('warn');
    await migrate(database, log);
    await migrate(database, log); // a second start changes nothing
    store = createStore(database);
  });
  beforeEach(async () => {
    await database`TRUNCATE reading`;
  });
  afterAll(() => database.end());

  test('gives the newest reading of each signal, bad ones too', async () => {
    await store.save([reading('a', 5, 1), reading('a', 1, null), reading('b', 9, 68.5)]);
    const latest = await store.latest(['a', 'b', 'never']);
    expect(latest.map((r) => [r.signal, r.value, r.quality])).toEqual([
      ['a', null, 'invalid'],
      ['b', 68.5, 'good'],
    ]);
  });

  test('keeps one copy of a reading sent twice', async () => {
    await store.save([reading('a', 1, 1)]);
    await store.save([reading('a', 1, 1)]);
    const [row] = await database`SELECT count(*)::int AS n FROM reading`;
    expect(row?.n).toBe(1);
  });

  test('averages history by stretch and leaves out invalid readings', async () => {
    const now = new Date();
    await store.save([reading('a', 3, 10), reading('a', 2, null), reading('a', 1, 20)]);
    const range = { from: minutesAgo(60), to: now, bucketSeconds: 86_400 * 7 };
    const { a = [], b } = await store.history(['a', 'b'], range);
    expect(a.reduce((sum, p) => sum + p.value, 0) / a.length).toBe(15);
    expect(b).toEqual([]);
  });

  test('finds changes of on/off points', async () => {
    await store.save([
      reading('call', 5, 0),
      reading('call', 4, 0),
      reading('call', 3, 1),
      reading('call', 1, 0),
    ]);
    const events = await store.events(['call'], 10);
    expect(events.map((e) => [e.at, e.on])).toEqual([
      [minutesAgo(1).toISOString(), false],
      [minutesAgo(3).toISOString(), true],
    ]);
  });

  test('gives a recording: minutes after its start, oldest first, without what could not be read', async () => {
    await store.save([
      reading('a', 10, 1.5),
      reading('a', 30, 1),
      reading('a', 20, null),
      reading('a', 60, 9),
      reading('b', 25, 2),
    ]);
    const samples = await store.samples(['a', 'b', 'never'], {
      from: minutesAgo(40),
      to: new Date(),
    });
    expect(samples).toEqual(
      new Map([
        ['a', { at: [10, 30], values: [1, 1.5] }],
        ['b', { at: [15], values: [2] }],
      ]),
    );
  });

  test('pairs each burner poll with the start counter', async () => {
    await store.save([reading('burning', 4, 0), reading('starts', 4, 7), reading('burning', 2, 1)]);
    const polls = await store.burnerPolls({ burning: 'burning', starts: 'starts' }, minutesAgo(60));
    expect(polls.map((p) => [p.burning, p.starts])).toEqual([
      [false, 7],
      [true, null],
    ]);
  });
});
