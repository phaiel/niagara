// The browser's snapshot loader: live first, then the bundled copy; simulated rooms only in Simulation mode; one
// missing kind never blanks the views that do not need it.
import assert from 'node:assert/strict';
import {loadApp} from './ui-harness.mjs';

const app = loadApp();
const {ctx, root, evalCode, snaps} = app;
const requests = [];

// Serves the bundled files, plus whatever `api` returns for /api/analytics_snapshots/<kind>.
async function load(mode, {api = {}, missing = []} = {}) {
  requests.length = 0;
  ctx.fetch = async url => {
    requests.push(url);
    const kind = url.match(/([a-z]+)(?:\.simulation)?(?:\.json)?$/)?.[1];
    const body = url.startsWith('/api/') ? api[url.split('/').pop()] : missing.includes(kind) ? null : bundled(url);
    return {ok: Boolean(body), status: body ? 200 : 404, json: async () => body};
  };
  evalCode(`mode='${mode}';houseFor=null;houseData=null;housePhase=null;houseChoice=null;live=null;page='home'`);
  await evalCode('loadHouse()');
  return evalCode('houseData');
}
function bundled(url) {
  const [, kind, simulation] = url.match(/([a-z]+)(\.simulation)?\.json$/);
  return kind === 'rooms' && !simulation ? null : snaps[kind];
}
const show = page => (evalCode(`page='${page}';selected=null;roomSel=null;routeRest='';render()`), root.innerHTML);

let data = await load('local');
assert.deepEqual(
  [data.house, data.envelope, data.solar].map(Boolean),
  [true, true, true],
  'Live falls back to the bundle',
);
assert.equal(data.rooms, null, 'Live never shows simulated rooms');
assert.ok(!requests.some(u => u.includes('simulation')), 'Live never asks for simulated rooms');
assert.ok(show('plan').includes('plan-stage'), 'Plan draws the house on a static preview in Live mode');

const learned = {...snaps.rooms, source: 'live'};
data = await load('local', {api: {rooms: learned, envelope: {...snaps.envelope, computed_at: '2027-01-01T00:00:00Z'}}});
assert.equal(data.rooms.source, 'live');
assert.equal(data.envelope.computed_at, '2027-01-01T00:00:00Z', 'the API wins over the bundle');

data = await load('demo');
assert.equal(data.rooms.source, 'simulation');
assert.equal((await load('snapshot')).rooms, null, 'Recorded mode has no learned rooms');

for (const kind of ['envelope', 'solar', 'rooms']) {
  await load('demo', {missing: [kind]});
  assert.ok(show('home').includes('class="fp'), `Home draws the plan without ${kind}`);
}
await load('demo', {missing: ['envelope']});
assert.ok(show('plan').includes('House model unavailable'), 'Plan waits for the envelope it needs');
await load('demo', {missing: ['solar']});
assert.ok(
  show('plan').includes('plan-stage') && show('analytics').includes('an-stage'),
  'Plan and Analytics draw without the sun',
);
await load('demo', {missing: ['house', 'envelope', 'solar', 'rooms']});
for (const page of ['home', 'plan', 'analytics', 'system']) assert.ok(show(page).includes('page-' + page), page);
console.log('PASS: snapshots fall back to the bundle, stay honest about simulation and load independently');
