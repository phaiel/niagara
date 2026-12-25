import {DatabaseSync} from 'node:sqlite';
import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {migrations} from './sqlite.mjs';
const db = new DatabaseSync(':memory:');
for (const f of migrations()) db.exec(f);
class Prepared {
  constructor(q, p = []) {
    this.q = q;
    this.p = p;
  }
  bind(...p) {
    return new Prepared(this.q, p);
  }
  async first() {
    return db.prepare(this.q).get(...this.p) || null;
  }
  async all() {
    return {results: db.prepare(this.q).all(...this.p)};
  }
  async run() {
    return {meta: {changes: db.prepare(this.q).run(...this.p).changes}};
  }
}
const env = {
  DB: {
    prepare: q => new Prepared(q),
    batch: async ss => {
      db.exec('BEGIN');
      try {
        const r = await Promise.all(ss.map(s => s.run()));
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  },
  TOKEN_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),
  VIESSMANN_CLIENT_ID: 'test',
  VIESSMANN_INSTALLATION: 'test',
  VIESSMANN_GATEWAY: 'test',
  VIESSMANN_DEVICE: '0',
};
const code = readFileSync('dist/server/index.js', 'utf8');
const {default: worker} = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const origin = 'https://hydronics.test';
const req = (path, method = 'GET') => worker.fetch(new Request(origin + path, {method}), env);
let started = await (await req('/api/collector')).json();
assert.equal(started.connected, false);
assert.equal(started.samples, 0);
const redirect = await req('/api/oauth/start');
assert.equal(redirect.status, 303);
const oauth = new URL(redirect.headers.get('location'));
assert.equal(oauth.searchParams.get('code_challenge_method'), 'S256');
const state = oauth.searchParams.get('state');
let calls = 0;
globalThis.fetch = async (url, options) => {
  if (url.endsWith('/token'))
    return Response.json({access_token: 'mock-token', refresh_token: 'mock-refresh', expires_in: 3600});
  assert.ok(url.endsWith('/features'));
  calls++;
  assert.equal(options.headers.Authorization, 'Bearer mock-token');
  return Response.json({
    data: [
      {feature: 'heating.burners.0', properties: {active: {value: true}}},
      {feature: 'heating.burners.0.modulation', properties: {value: {value: 12.1}}},
      {feature: 'heating.burners.0.statistics', properties: {starts: {value: 780}, hours: {value: 475}}},
      {feature: 'heating.boiler.sensors.temperature.commonSupply', properties: {value: {value: 40, unit: 'celsius'}}},
      {feature: 'heating.sensors.temperature.outside', properties: {value: {value: 4, unit: 'celsius'}}},
    ],
  });
};
const callback = await req('/api/oauth/callback?state=' + state + '&code=test');
assert.equal(callback.headers.get('location'), '/?oauth=connected#integrations');
assert.ok(!db.prepare('SELECT encrypted FROM oauth_credentials').get().encrypted.includes('mock-token'));
const replay = await req('/api/oauth/callback?state=' + state + '&code=test');
assert.equal(replay.headers.get('location'), '/?oauth=invalid#integrations');
const p = await (await req('/api/sources/viessmann/poll', 'POST')).json();
assert.ok(p.ok);
assert.equal(p.observations, 8);
const again = await (await req('/api/sources/viessmann/poll', 'POST')).json();
assert.equal(again.skipped, true);
assert.equal(calls, 1);
const end = await (await req('/api/collector')).json();
assert.equal(end.samples, 8);
assert.equal((await req('/')).status, 200);
const get = async path => {
  const r = await req(path);
  assert.equal(r.status, 200, path);
  return r.json();
};
const snaps = await get('/api/analytics_snapshots');
assert.deepEqual(
  snaps.map(s => s.kind),
  ['house', 'envelope', 'solar'],
);
assert.ok(!('data' in snaps[0]));
const envelopeSnap = await get('/api/analytics_snapshots/envelope');
assert.equal(envelopeSnap.object, 'analytics_snapshot');
assert.ok(envelopeSnap.data.phases.current.elements.length > 0);
assert.equal((await req('/api/analytics_snapshots/rooms')).status, 404, 'simulated rooms stay browser-only');
assert.equal((await req('/analytics/rooms.simulation.json')).status, 200);
const initialStates = await get('/api/signal_states?signal_id=boiler.api_supply,boiler.active,boiler.gas_day');
assert.equal(initialStates[0].latest_observation.value, 104);
assert.equal(initialStates[1].latest_observation.value, true);
assert.equal(initialStates[2].quality, 'invalid');
assert.equal((await req('/api/v1/assets')).status, 404);
assert.equal((await req('/api/v2/assets')).status, 404);
const boiler = await get('/api/assets/boiler');
assert.ok(boiler.ports.length);
assert.ok(boiler.signals.length);
assert.ok(!('ports' in boiler.ports[0]));
assert.ok(!('ports' in (await get('/api/assets/boiler?include=none'))));
assert.deepEqual(await get('/api/assets/boiler/ports'), boiler.ports);
const z = await get('/api/zones/living');
assert.equal(z.room.id, 'room_living');
assert.ok(z.thermostat.id);
assert.ok(!('zones' in z.room));
const c = await get('/api/connections/' + encodeURIComponent('boiler.supply>separator.primary_supply'));
assert.equal(c.from_port.id, 'boiler.supply');
assert.equal(c.to_port.id, 'separator.primary_supply');
assert.equal((await req('/api/assets/boiler?include=bad')).status, 400);
console.log('PASS: SQLite, OAuth, unversioned REST, typed and shallow nested relationships');
const api2 = '/api';
const v2spec = await get('/openapi.json');
assert.equal(v2spec.openapi, '3.0.3');
assert.ok(v2spec.paths['/api/assets/{id}']);
const page1 = await req(api2 + '/assets?per_page=2');
assert.equal(page1.status, 200);
assert.equal(page1.headers.get('X-Per-Page'), '2');
const firstPage = await page1.json();
const cursor = page1.headers.get('X-After-Cursor');
assert.ok(cursor);
assert.equal(firstPage.length, 2);
assert.ok(firstPage[0].id > firstPage[1].id);
for (const f of ['id', 'object', 'live_mode', 'created_at', 'updated_at', 'metadata'])
  assert.ok(Object.hasOwn(firstPage[0], f));
const secondPage = await get(api2 + '/assets?per_page=2&after_cursor=' + encodeURIComponent(cursor));
assert.equal(secondPage.length, 2);
assert.ok(secondPage[0].id < firstPage[1].id);
assert.equal(
  (await req(api2 + '/assets?per_page=2&kind=boiler&after_cursor=' + encodeURIComponent(cursor))).status,
  400,
);
assert.equal((await req(api2 + '/assets?per_page=101')).status, 400);
const sigs = await get(api2 + '/signals?expected_seconds[gte]=120&expected_seconds[lte]=180');
assert.ok(sigs.length);
assert.ok(sigs.every(s => s.expected_seconds >= 120 && s.expected_seconds <= 180));
assert.deepEqual(await get(api2 + '/signals?expected_seconds[gte]=180&expected_seconds[lte]=120'), []);
const bad = await req(api2 + '/signals?expected_seconds[gte]=oops');
assert.equal(bad.status, 400);
assert.equal((await bad.json()).code, 'invalid_range');
const a = await get(api2 + '/assets/boiler');
assert.equal(a.object, 'asset');
assert.equal(a.live_mode, false);
assert.equal(a.created_at, null);
const missing = await req(api2 + '/assets/missing');
assert.equal(missing.status, 404);
assert.ok((await missing.json()).hint);
const obs = await get(
  api2 +
    '/observations?signal_id=boiler.active&observed_at[in_the_last][amount]=1&observed_at[in_the_last][unit]=hours',
);
assert.equal(obs.length, 1);
assert.equal(obs[0].value, true);
assert.equal(obs[0].live_mode, true);
assert.deepEqual(await get(api2 + '/observations/' + obs[0].id), obs[0]);
assert.deepEqual(
  await get(api2 + '/observations?signal_id=boiler.active&observed_at[gte]=2027-12-01&observed_at[lte]=2026-12-01'),
  [],
);
const num = await get(api2 + '/observations?signal_id=boiler.modulation&value[gt]=10&value[lte]=15');
assert.equal(num[0].value, 12.1);
const ts = Date.now() - 30000;
db.prepare(
  'INSERT INTO observation(time,signal_id,source_id,received_at,value_number,quality) VALUES(?,?,?,?,?,?)',
).run(ts, 'boiler.modulation', 'viessmann', ts, 11, 'good');
const obsPage1 = await req(api2 + '/observations?signal_id=boiler.modulation&per_page=1');
const ob1 = await obsPage1.json();
assert.equal(ob1.length, 1);
const obsPage2 = await get(
  api2 +
    '/observations?signal_id=boiler.modulation&per_page=1&after_cursor=' +
    encodeURIComponent(obsPage1.headers.get('X-After-Cursor')),
);
assert.equal(obsPage2.length, 1);
assert.notEqual(ob1[0].id, obsPage2[0].id);
const pair = {from_port_id: 'boiler.supply', to_port_id: 'separator.primary_supply', kind: 'supply'};
const simulate = async obj =>
  worker.fetch(
    new Request(
      origin + api2 + '/connections/' + encodeURIComponent('boiler.supply>separator.primary_supply') + '?simulate=true',
      {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(obj)},
    ),
    env,
  );
const proposal = await simulate(pair);
assert.equal(proposal.status, 200);
const preview = await proposal.json();
assert.equal(preview.simulated, true);
assert.equal(preview.connection.from_port_id, pair.from_port_id);
assert.deepEqual(await (await simulate(pair)).json(), preview);
assert.equal((await simulate({...pair, kind: 'control'})).status, 422);
assert.equal((await req(api2 + '/connections', 'POST')).status, 400);
console.log(
  'PASS: OpenAPI, shallow resource paths, canonical envelopes, deterministic cursor paging, typed ranges, observation retrieval, structured errors and dry-run validation',
);
const stateProjection = await get(api2 + '/signal_states?signal_id=boiler.active,boiler.return');
assert.equal(stateProjection[0].latest_observation.value, true);
assert.equal(stateProjection[1].quality, 'unbound');
assert.equal(stateProjection[1].latest_observation, null);
const seriesProjection = await get(
  api2 +
    '/observation_series?signal_id=boiler.modulation&aggregate=max&observed_at[in_the_last][amount]=1&observed_at[in_the_last][unit]=hours',
);
assert.equal(seriesProjection[0].object, 'observation_series');
assert.ok(seriesProjection[0].points.some(p => p.value === 12.1));
const intervalProjection = await get(api2 + '/interval_profiles/burner/summary');
assert.equal(intervalProjection.object, 'interval_summary');
assert.equal(intervalProjection.intervals[0].completeness, 'partial');
const health = await get(api2 + '/source_statuses');
assert.equal(health.find(s => s.source_id === 'viessmann').status, 'connected');
assert.equal(health.find(s => s.source_id === 'home_assistant').status, 'unconfigured');
assert.equal((await req('/openapi.yaml')).status, 200);
console.log('PASS: bounded signal states, series, intervals, source health and YAML spec');

const mutate = async (path, method, body, headers = {}) =>
  worker.fetch(
    new Request(origin + path, {
      method,
      headers: {'Content-Type': 'application/json', ...headers},
      body: JSON.stringify(body),
    }),
    env,
  );
assert.equal(db.prepare('SELECT count(*) AS n FROM model_configuration').get().n, 0);
const roomPath = '/api/rooms/test_room';
let resp = await mutate('/api/rooms?simulate=true', 'POST', {id: 'test_room', name: 'Test room'});
assert.equal(resp.status, 200);
assert.equal((await resp.json()).resource.name, 'Test room');
assert.equal((await req(roomPath)).status, 404);
resp = await mutate('/api/rooms', 'POST', {id: 'test_room', name: 'Test room', floor: 'Basement'});
assert.equal(resp.status, 201);
assert.ok((await resp.json()).created_at);
assert.equal((await get(roomPath)).floor, 'Basement');
assert.equal((await mutate('/api/rooms', 'POST', {id: 'test_room', name: 'Duplicate'})).status, 409);
resp = await mutate(roomPath, 'PATCH', {name: 'Renamed'});
assert.equal(resp.status, 200);
const renamed = await resp.json();
assert.equal(renamed.name, 'Renamed');
assert.equal(renamed.floor, 'Basement');
assert.equal((await get(roomPath)).name, 'Renamed');
assert.equal((await mutate(roomPath, 'PATCH', {id: 'change'})).status, 422);
assert.equal((await mutate('/api/zones', 'POST', {id: 'bad_zone', name: 'Bad', room_id: 'missing'})).status, 422);
assert.equal((await mutate('/api/signals/boiler.active', 'PATCH', {data_type: 'number'})).status, 422);
assert.equal((await mutate(roomPath, 'PATCH', {metadata: {token: 'private'}})).status, 422);
assert.equal((await mutate(roomPath, 'PATCH', {name: 'Cross origin'}, {Origin: 'https://other.test'})).status, 403);
assert.equal((await req(roomPath, 'DELETE')).status, 405);
assert.equal(
  (await get('/api/rooms?floor=Basement')).some(r => r.id === 'test_room'),
  true,
);
assert.equal((await get('/api/observations?signal_id=boiler.active'))[0].value, true);
assert.equal(
  (await mutate('/api/assets', 'POST', {id: 'new_asset', name: 'New equipment', kind: 'sensor'})).status,
  201,
);
assert.equal(
  (
    await mutate('/api/ports', 'POST', {
      id: 'new_asset.out',
      asset_id: 'new_asset',
      name: 'Out',
      medium: 'telemetry',
      direction: 'out',
    })
  ).status,
  201,
);
assert.equal((await get('/api/assets/new_asset')).ports[0].id, 'new_asset.out');
assert.equal((await mutate('/api/interval_profiles/burner', 'PATCH', {short_seconds: 480})).status, 200);
assert.equal((await get('/api/interval_profiles/burner')).short_seconds, 480);
env.PUBLIC_ORIGIN = 'https://niagara.example';
assert.equal(
  (await mutate(roomPath, 'PATCH', {name: 'Renamed'}, {Origin: 'https://niagara.example'})).status,
  200,
  'a write from the public address passes behind a proxy',
);
assert.equal((await mutate(roomPath, 'PATCH', {name: 'x'}, {Origin: 'https://other.test'})).status, 403);
assert.equal(
  new URL(new URL((await req('/api/oauth/start')).headers.get('location')).searchParams.get('redirect_uri')).origin,
  'https://niagara.example',
);
delete env.PUBLIC_ORIGIN;
{
  const real = Date.now,
    at = real() + 600000;
  Date.now = () => at;
  const count = () => db.prepare('SELECT count(*) AS n FROM observation').get().n;
  try {
    assert.ok((await (await req('/api/sources/viessmann/poll', 'POST')).json()).ok);
    const n = count();
    db.exec('UPDATE source_status SET next_due=0');
    const again = await (await req('/api/sources/viessmann/poll', 'POST')).json();
    assert.ok(again.ok, 'a repeated poll timestamp is ignored, not an error');
    assert.equal(count(), n);
  } finally {
    Date.now = real;
  }
}
console.log(
  'PASS: durable create and scoped patch, simulation, reference integrity, idempotency/conflict, origin, secrets, preserved telemetry',
);

// All ten domain configuration collections accept validated writes.
const creations = [
  ['sources', {id: 'fixture_mqtt', label: 'Fixture MQTT', kind: 'mqtt'}],
  ['zones', {id: 'fixture_zone', name: 'Fixture zone', room_id: 'test_room'}],
  ['signals', {id: 'fixture_number', label: 'Number', data_type: 'number', source_id: 'fixture_mqtt'}],
  ['signals', {id: 'fixture_calc', label: 'Derived test', data_type: 'number', source_id: 'derived'}],
  ['calculations', {id: 'fixture_calc', operation: 'sum', inputs: ['fixture_number']}],
  ['circuits', {id: 'fixture_circuit', label: 'Fixture circuit', asset_id: 'new_asset', members: ['new_asset']}],
  ['ports', {id: 'new_asset.in', asset_id: 'new_asset', name: 'In', medium: 'telemetry', direction: 'in'}],
  [
    'connections',
    {id: 'fixture_edge', from_port_id: 'new_asset.out', to_port_id: 'boiler.outdoor_input', kind: 'measurement'},
  ],
  ['interval_profiles', {id: 'fixture_interval', label: 'Fixture interval', state_signal_id: 'boiler.active'}],
];
for (const [coll, body] of creations) {
  const r = await mutate('/api/' + coll, 'POST', body);
  assert.equal(r.status, 201, coll + ' ' + (await r.clone().text()));
  const saved = await get('/api/' + coll + '/' + body.id);
  assert.equal(saved.id, body.id);
  const updated = await mutate('/api/' + coll + '/' + body.id, 'PATCH', {metadata: {fixture: true}});
  assert.equal(updated.status, 200, coll + ' ' + (await updated.clone().text()));
  assert.equal((await updated.json()).metadata.fixture, true);
}
assert.equal((await mutate('/api/calculations/fixture_calc', 'PATCH', {inputs: ['fixture_calc']})).status, 422);
console.log('PASS: all ten configuration collections support POST and PATCH, dependency cycles rejected');
if (process.env.CONTRACT_FIXTURES) {
  const spec = JSON.parse(readFileSync('dist/openapi.json', 'utf8')),
    fixtures = [];
  for (const collection of Object.keys(
    JSON.parse(readFileSync('local/config/api-contract.json', 'utf8')).collections,
  )) {
    const path = '/api/' + collection,
      query = collection === 'observations' ? '?signal_id=boiler.active' : '';
    fixtures.push({path, method: 'get', status: 200, body: await get(path + query)});
  }
  fixtures.push(
    {path: '/api/rooms/{id}', method: 'patch', status: 200, body: renamed},
    {path: '/api/collector', method: 'get', status: 200, body: await get('/api/collector')},
    {path: '/api/source_statuses', method: 'get', status: 200, body: await get('/api/source_statuses')},
    {
      path: '/api/signal_states',
      method: 'get',
      status: 200,
      body: await get('/api/signal_states?signal_id=boiler.active'),
    },
    {
      path: '/api/interval_profiles/{id}/summary',
      method: 'get',
      status: 200,
      body: await get('/api/interval_profiles/burner/summary'),
    },
  );
  writeFileSync(process.env.CONTRACT_FIXTURES, JSON.stringify(fixtures));
}
