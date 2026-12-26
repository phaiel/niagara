import { houses } from '@niagara/house';
import { signalsOf } from '@niagara/telemetry';
import { expect, test } from 'vitest';
import type { Store } from '../database/store.ts';
import { createHealth } from '../health.ts';
import { createLog } from '../log.ts';
import { createApp } from './app.ts';

const house = houses()[0];
if (!house) throw new Error('No house');

const emptyStore: Store = {
  save: async () => {},
  latest: async () => [],
  history: async (signals) => Object.fromEntries(signals.map((s) => [s, []])),
  events: async () => [],
  samples: async () => new Map(),
  burnerPolls: async () => [
    { at: '2026-12-25T10:00:00.000Z', burning: false, starts: 1 },
    { at: '2026-12-25T10:02:00.000Z', burning: true, starts: 2 },
    { at: '2026-12-25T10:04:00.000Z', burning: false, starts: 2 },
  ],
};
const app = (store: Partial<Store> = {}) =>
  createApp({
    store: { ...emptyStore, ...store },
    learner: { tuning: async () => ({ current: null, trials: [], days: null }) },
    health: createHealth(),
    signals: signalsOf(house),
    log: createLog('error').child({}, { level: 'silent' }),
    webRoot: 'nowhere',
  });

test('a source that was never set up says so', async () => {
  const response = await app().request('/api/latest');
  expect(await response.json()).toMatchObject({
    readings: [],
    sources: [
      { source: 'viessmann', connected: false, problem: 'Not set up' },
      { source: 'mqtt', connected: false },
      { source: 'weather', connected: false },
    ],
  });
});

test('history covers what was asked, in at most 600 points', async () => {
  const response = await app().request('/api/history?signals=living.temperature&hours=168');
  expect(await response.json()).toEqual({
    bucketSeconds: 1008,
    series: { 'living.temperature': [] },
  });
});

test.each([
  ['/api/history', 'signals'],
  ['/api/history?signals=attic.ghost', 'Unknown signals: attic.ghost'],
  ['/api/history?signals=living.temperature&hours=99999', 'hours'],
  ['/api/events?limit=0', 'limit'],
])('%s is refused with a reason', async (path, reason) => {
  const response = await app().request(path);
  expect(response.status).toBe(400);
  expect((await response.json()).message).toContain(reason);
});

test('cycles are worked out from the polls', async () => {
  const response = await app().request('/api/cycles');
  expect((await response.json()).cycles).toEqual([
    {
      startedAt: '2026-12-25T10:02:00.000Z',
      stoppedAt: '2026-12-25T10:04:00.000Z',
      complete: true,
    },
  ]);
});

test('nothing can be written', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
    expect((await app().request('/api/latest', { method })).status).toBe(404);
});

test('a failure tells the caller nothing about the inside', async () => {
  const broken = app({ latest: () => Promise.reject(new Error('password=hunter2')) });
  const response = await broken.request('/api/latest');
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('hunter2');
});

test('the API describes itself', async () => {
  const document = await (await app().request('/api/openapi.json')).json();
  expect(Object.keys(document.paths)).toEqual([
    '/api/latest',
    '/api/history',
    '/api/events',
    '/api/cycles',
    '/api/tuning',
  ]);
});
