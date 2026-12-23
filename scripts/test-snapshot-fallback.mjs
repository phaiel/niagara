import assert from 'node:assert/strict';
import {loadApp} from './ui-harness.mjs';

const {ctx, evalCode, snaps} = loadApp();
const calls = [];
ctx.fetch = async url => {
  const path = String(url);
  calls.push(path);
  if (path.startsWith('/api/analytics_snapshots/')) return {ok: false, status: 404, json: async () => ({})};
  const kind = path.match(/analytics\/([a-z]+)(?:\.simulation)?\.json/)?.[1];
  if (kind && snaps[kind]) return {ok: true, status: 200, json: async () => snaps[kind]};
  return {ok: false, status: 404, json: async () => ({})};
};

evalCode(`mode='local'`);
const house = await evalCode(`snapshotGet('house')`);
assert.equal(house.kind, 'house');
assert.ok(calls.some(path => path.startsWith('/api/analytics_snapshots/house')));
assert.ok(calls.some(path => path.includes('analytics/house.json')));

calls.length = 0;
const rooms = await evalCode(`snapshotGet('rooms')`);
assert.equal(rooms, null, 'Live mode does not fall back to the simulated rooms snapshot');
assert.ok(!calls.some(path => path.includes('rooms.simulation.json')));

evalCode(`mode='demo'`);
calls.length = 0;
const simulated = await evalCode(`snapshotGet('rooms')`);
assert.equal(simulated.kind, 'rooms');
assert.ok(calls.every(path => !path.startsWith('/api/')));
console.log('PASS: Live mode uses a bundled house snapshot when the analytics API is missing, and does not load simulated rooms');
