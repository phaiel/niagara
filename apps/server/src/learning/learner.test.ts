import { houses } from '@niagara/house';
import { signalsOf, type Trial } from '@niagara/telemetry';
import { LOOK_BACK_DAYS, NEEDED_DAYS } from '@niagara/twin';
import { expect, test } from 'vitest';
import type { Store } from '../database/store.ts';
import type { Tunings } from '../database/tunings.ts';
import { createLog } from '../log.ts';
import { type Job, tuneApart } from './apart.ts';
import { basisOf } from './basis.ts';
import { createLearner } from './learner.ts';

const found = houses().find((h) => h.built);
if (!found) throw new Error('No built house');
const house = found;
const HOUR = 3_600_000;

const TRIAL: Trial = {
  trainedFrom: '2027-01-01T05:00:00.000Z',
  testedFrom: '2027-01-08T05:00:00.000Z',
  testedTo: '2027-01-11T05:00:00.000Z',
  traits: [{ id: 'heat_loss', value: 0.8, low: 0.7, high: 0.9 }],
  before: { roomsF: 2, heat: 0.1 },
  after: { roomsF: 0.3, heat: 0.05 },
  adopted: true,
};

function learning(
  tune: (job: Job) => Promise<{ days: number; trial: Trial | null }>,
  lastAt?: Date,
) {
  const saved: Trial[] = [];
  const asked: { from: Date; to: Date }[] = [];
  const tunings: Tunings = {
    save: async (_, trial) => void saved.unshift(trial),
    current: async () => saved.find((t) => t.adopted) ?? null,
    recent: async () => saved,
    lastMadeAt: async () => lastAt ?? null,
  };
  const store = {
    samples: async (_: string[], range: { from: Date; to: Date }) => {
      asked.push(range);
      return new Map();
    },
  } as unknown as Store;
  const log = createLog('error').child({}, { level: 'silent' });
  const learner = createLearner({ house, signals: signalsOf(house), store, tunings, tune, log });
  return { learner, saved, asked };
}

test('keeps what it learned, and starts the next night from it', async () => {
  const jobs: Job[] = [];
  const { learner, saved } = learning(async (job) => {
    jobs.push(job);
    return { days: 12, trial: TRIAL };
  });
  expect(await learner.tryAgain()).toBe(24 * HOUR);
  await learner.tryAgain();
  expect(saved).toHaveLength(2);
  expect(jobs.map((j) => j.current)).toEqual([{}, { heat_loss: 0.8 }]);
  expect(await learner.tuning()).toMatchObject({
    current: TRIAL,
    days: { usable: 12, needed: NEEDED_DAYS },
  });
});

test('looks back whole days, ending on the hour', async () => {
  const { learner, asked } = learning(async () => ({ days: 0, trial: null }));
  await learner.tryAgain();
  const [range] = asked;
  expect(Number(range?.to) % HOUR).toBe(0);
  expect((Number(range?.to) - Number(range?.from)) / (24 * HOUR)).toBe(LOOK_BACK_DAYS);
});

test('a restart does not make it learn twice in a day', async () => {
  const { learner, asked } = learning(
    async () => ({ days: 12, trial: TRIAL }),
    new Date(Date.now() - 20 * HOUR),
  );
  const wait = await learner.tryAgain();
  expect(asked).toEqual([]);
  expect(wait / HOUR).toBeCloseTo(4, 1);
});

test('a night that fails is tried again in an hour, and takes nothing down', async () => {
  const { learner, saved } = learning(() => Promise.reject(new Error('Out of memory')));
  expect(await learner.tryAgain()).toBe(HOUR);
  expect(saved).toEqual([]);
  expect(await learner.tuning()).toEqual({ current: null, trials: [], days: null });
});

test('the tuner runs on its own thread, and says so when a house is unknown', async () => {
  const recording = { startMs: 0, days: 1, samples: new Map() };
  const { signal } = new AbortController();
  expect(await tuneApart({ houseId: house.id, recording, current: {} }, signal)).toEqual({
    days: 0,
    trial: null,
  });
  await expect(tuneApart({ houseId: 'castle', recording, current: {} }, signal)).rejects.toThrow(
    'No house called castle',
  );
});

test('any change to the house as described makes for a new basis', () => {
  const basis = basisOf(house);
  expect(basisOf(house)).toBe(basis);
  expect(basisOf({ ...house, airChanges: house.airChanges * 1.01 })).not.toBe(basis);
  const [window] = houses({ windows: 'single' }).filter((h) => h.built);
  if (window) expect(basisOf(window)).not.toBe(basis);
});
