import type { Trial } from '@niagara/telemetry';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { testDatabaseUrl } from '../environment.ts';
import { createLog } from '../log.ts';
import { connect, type Database } from './connect.ts';
import { migrate } from './migrate.ts';
import { createTunings, type Tunings } from './tunings.ts';

const url = testDatabaseUrl;

const trial = (day: number, adopted: boolean): Trial => ({
  trainedFrom: `2027-01-0${day}T05:00:00.000Z`,
  testedFrom: `2027-01-1${day}T05:00:00.000Z`,
  testedTo: `2027-01-2${day}T05:00:00.000Z`,
  traits: [{ id: 'heat_loss', value: 0.8 + day / 100, low: 0.7, high: 0.9 }],
  before: { roomsF: 2, heat: 0.1 },
  after: { roomsF: 0.3, heat: null },
  adopted,
});

describe.runIf(url)('what was learned', () => {
  let database: Database;
  let tunings: Tunings;
  beforeAll(async () => {
    database = connect(url ?? '');
    await migrate(database, createLog('warn'));
    tunings = createTunings(database);
  });
  beforeEach(() => database`TRUNCATE tuning`);
  afterAll(() => database.end());

  test('comes back as it went in', async () => {
    await tunings.save('a', trial(1, true));
    expect(await tunings.current('a')).toEqual(trial(1, true));
  });

  test('is the newest that was adopted, not the newest', async () => {
    for (const t of [trial(1, true), trial(2, true), trial(3, false)]) await tunings.save('a', t);
    expect(await tunings.current('a')).toEqual(trial(2, true));
    expect(await tunings.recent('a', 2)).toEqual([trial(3, false), trial(2, true)]);
  });

  test('says nothing about a house described differently', async () => {
    await tunings.save('a', trial(1, true));
    expect(await tunings.current('b')).toBeNull();
    expect(await tunings.lastMadeAt('b')).toBeNull();
    expect(await tunings.lastMadeAt('a')).toBeInstanceOf(Date);
  });
});
